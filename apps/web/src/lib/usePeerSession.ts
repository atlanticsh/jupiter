import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PeerLinkManager, type ConnectionDiagnostics, type PeerLinkSnapshot } from './peerLinkManager'
import {
  SignalingClient,
  createRoom,
  signalingUrl,
  type ServerMessage,
} from './signaling'

export type SessionState =
  | 'idle'
  | 'signaling'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed'
  | 'disconnected'

export interface LogEntry {
  at: number
  kind: 'info' | 'signal' | 'data' | 'error'
  text: string
}

export function usePeerSession(apiBaseUrl: string) {
  const [sessionState, setSessionState] = useState<SessionState>('idle')
  const [selfPeerId, setSelfPeerId] = useState<string | null>(null)
  const [remotePeerId, setRemotePeerId] = useState<string | null>(null)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [log, setLog] = useState<LogEntry[]>([])
  const [lastReceived, setLastReceived] = useState<string | null>(null)
  const [diagnostics, setDiagnostics] = useState<ConnectionDiagnostics | null>(null)

  const signalingRef = useRef<SignalingClient | null>(null)
  const managerRef = useRef<PeerLinkManager | null>(null)
  const knownPeersRef = useRef<Map<string, boolean>>(new Map())
  const sessionEpochRef = useRef(0)
  const mountedRef = useRef(true)

  const appendLog = useCallback((kind: LogEntry['kind'], text: string) => {
    if (!mountedRef.current) return
    setLog((previous) => [...previous.slice(-199), { at: Date.now(), kind, text }])
  }, [])

  const applyPeerSnapshot = useCallback((snapshot: PeerLinkSnapshot) => {
    if (!mountedRef.current) return
    setRemotePeerId(snapshot.primaryPeerId)
    if (snapshot.openLinkCount > 0) {
      setSessionState('connected')
    } else if (signalingRef.current !== null) {
      // No open link: the last diagnostics reading no longer describes the
      // active path, so drop it instead of showing stale values.
      setDiagnostics(null)
      setSessionState(snapshot.linkCount > 0 ? 'connecting' : 'signaling')
    } else {
      setDiagnostics(null)
      setSessionState('disconnected')
    }
  }, [])

  const maybeConnectSinglePeer = useCallback(() => {
    const manager = managerRef.current
    if (!manager || manager.hasActiveLink()) return
    if (knownPeersRef.current.size !== 1) {
      applyPeerSnapshot({ primaryPeerId: null, linkCount: 0, openLinkCount: 0 })
      return
    }

    const entry = knownPeersRef.current.entries().next().value
    if (!entry) return
    const [peerId, mayInitiate] = entry
    if (mayInitiate) manager.ensure(peerId, true)
    else applyPeerSnapshot({ primaryPeerId: null, linkCount: 0, openLinkCount: 0 })
  }, [applyPeerSnapshot])

  const teardownSession = useCallback(
    (finalState: SessionState = 'disconnected') => {
      sessionEpochRef.current += 1
      const signaling = signalingRef.current
      const manager = managerRef.current
      signalingRef.current = null
      managerRef.current = null
      knownPeersRef.current.clear()
      manager?.close()
      signaling?.close()
      if (mountedRef.current) {
        setSelfPeerId(null)
        setRemotePeerId(null)
        setDiagnostics(null)
        setSessionState(finalState)
      }
    },
    [],
  )

  const handleServerMessage = useCallback(
    (message: ServerMessage) => {
      const manager = managerRef.current
      if (!signalingRef.current || !manager) return

      switch (message.type) {
        case 'connected':
          setSelfPeerId(message.peerId)
          knownPeersRef.current.clear()
          for (const peerId of message.peers) knownPeersRef.current.set(peerId, true)
          appendLog(
            'info',
            message.peers.length > 0
              ? `joined as ${message.peerId}; room has ${message.peers.length} peer(s)`
              : `joined as ${message.peerId}; room is empty, waiting for a peer`,
          )
          if (message.peers.length > 1) {
            appendLog('info', 'M1 isolation active: waiting until exactly one remote remains')
          }
          maybeConnectSinglePeer()
          break

        case 'peer-joined':
          knownPeersRef.current.set(message.peerId, false)
          appendLog('info', `peer ${message.peerId} joined`)
          // The newer peer creates the offer for this pair.
          break

        case 'peer-left':
          knownPeersRef.current.delete(message.peerId)
          appendLog('info', `peer ${message.peerId} left`)
          manager.remove(message.peerId)
          maybeConnectSinglePeer()
          break

        case 'offer':
          if (!knownPeersRef.current.has(message.fromPeerId)) {
            knownPeersRef.current.set(message.fromPeerId, false)
          }
          if (!manager.hasActiveLink() && knownPeersRef.current.size !== 1) {
            appendLog('info', `M1 isolated offer from ${message.fromPeerId}; room has multiple remotes`)
            break
          }
          manager.acceptOffer(message.fromPeerId, message.sdp)
          break

        case 'answer':
          manager.acceptAnswer(message.fromPeerId, message.sdp)
          break

        case 'ice-candidate':
          if (!knownPeersRef.current.has(message.fromPeerId)) {
            knownPeersRef.current.set(message.fromPeerId, false)
          }
          manager.acceptCandidate(message.fromPeerId, message.candidate)
          break

        case 'room-closed':
          appendLog('error', 'room closed')
          teardownSession('disconnected')
          break

        case 'error':
          appendLog('error', `${message.code}: ${message.message}`)
          break
      }
    },
    [appendLog, maybeConnectSinglePeer, teardownSession],
  )

  const join = useCallback(
    async (id: string, joinToken?: string | null) => {
      if (signalingRef.current) {
        appendLog('error', 'already in a session')
        return
      }

      const normalized = id.toUpperCase()
      sessionEpochRef.current += 1
      const epoch = sessionEpochRef.current
      setRoomId(normalized)
      setLastReceived(null)
      setSessionState('signaling')

      let url: string
      try {
        url = signalingUrl(apiBaseUrl, normalized, joinToken)
      } catch {
        appendLog('error', 'invalid room ID')
        setSessionState('failed')
        return
      }

      appendLog('info', `connecting signaling to ${url}`)
      let signaling: SignalingClient
      signaling = new SignalingClient(url, {
        onMessage: handleServerMessage,
        onProtocolError: (message) => appendLog('error', `signaling protocol: ${message}`),
        onStatus: (status) => {
          if (signalingRef.current !== signaling || sessionEpochRef.current !== epoch) return
          appendLog(status === 'error' ? 'error' : 'info', `signaling: ${status}`)
          if (status === 'error') setSessionState('failed')
          if (status === 'closed') teardownSession('disconnected')
        },
      })
      const manager = new PeerLinkManager({
        send: (message) => signaling.send(message),
        log: appendLog,
        onData: (text) => {
          if (mountedRef.current) setLastReceived(text)
        },
        onChange: applyPeerSnapshot,
        onReconnecting: () => {
          if (mountedRef.current) setSessionState('reconnecting')
        },
        onDiagnostics: (_peerId, snapshot) => {
          if (!mountedRef.current) return
          // null means the link is gone; keep the last reading while the
          // teardown state propagates so the UI does not flicker.
          if (snapshot !== null) setDiagnostics(snapshot)
        },
      })
      signalingRef.current = signaling
      managerRef.current = manager

      try {
        await signaling.connect()
      } catch (error) {
        if (signalingRef.current !== signaling || sessionEpochRef.current !== epoch) return
        appendLog('error', `signaling connection failed: ${String(error)}`)
        teardownSession('failed')
      }
    },
    [apiBaseUrl, appendLog, applyPeerSnapshot, handleServerMessage, teardownSession],
  )

  const createAndJoin = useCallback(async () => {
    const requestEpoch = sessionEpochRef.current
    try {
      const { roomId: id } = await createRoom(apiBaseUrl)
      if (!mountedRef.current || sessionEpochRef.current !== requestEpoch) return
      appendLog('info', `room created: ${id}`)
      await join(id)
    } catch (error) {
      if (!mountedRef.current || sessionEpochRef.current !== requestEpoch) return
      appendLog('error', `could not create room: ${String(error)}`)
      setSessionState('failed')
    }
  }, [apiBaseUrl, appendLog, join])

  const sendPing = useCallback(() => {
    if (!managerRef.current?.sendPing()) appendLog('error', 'no open datachannel')
  }, [appendLog])

  const leave = useCallback(() => {
    signalingRef.current?.send({ type: 'leave' })
    teardownSession('disconnected')
  }, [teardownSession])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      teardownSession('disconnected')
    }
  }, [teardownSession])

  return useMemo(
    () => ({
      sessionState,
      selfPeerId,
      remotePeerId,
      roomId,
      log,
      lastReceived,
      diagnostics,
      join,
      createAndJoin,
      sendPing,
      leave,
    }),
    [
      sessionState,
      selfPeerId,
      remotePeerId,
      roomId,
      log,
      lastReceived,
      diagnostics,
      join,
      createAndJoin,
      sendPing,
      leave,
    ],
  )
}
