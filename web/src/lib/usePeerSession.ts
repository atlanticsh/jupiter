import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  SignalingClient,
  createRoom,
  signalingUrl,
  type ServerMessage,
} from './signaling'

/**
 * Peer session state for the M1 DataChannel milestone.
 *
 * Connection states follow the milestone vocabulary; direct vs relay
 * refinement arrives in M2/M3.
 */
export type SessionState =
  | 'idle'
  | 'signaling' // WS connecting / waiting for a remote peer
  | 'connecting' // RTCPeerConnection in progress
  | 'connected' // DataChannel open
  | 'reconnecting'
  | 'failed'
  | 'disconnected'

export interface LogEntry {
  at: number
  kind: 'info' | 'signal' | 'data' | 'error'
  text: string
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
}

export function usePeerSession(apiBaseUrl: string) {
  const [sessionState, setSessionState] = useState<SessionState>('idle')
  const [selfPeerId, setSelfPeerId] = useState<string | null>(null)
  const [remotePeerId, setRemotePeerId] = useState<string | null>(null)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [log, setLog] = useState<LogEntry[]>([])
  const [lastReceived, setLastReceived] = useState<string | null>(null)

  const signalingRef = useRef<SignalingClient | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const channelRef = useRef<RTCDataChannel | null>(null)
  const selfIdRef = useRef<string | null>(null)
  /** Peers already present when we joined — they own the offer. */
  const existingPeersRef = useRef<Set<string>>(new Set())
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(
    new Map(),
  )

  const appendLog = useCallback(
    (kind: LogEntry['kind'], text: string) => {
      setLog((prev) => [...prev.slice(-199), { at: Date.now(), kind, text }])
    },
    [],
  )

  const teardownPeerConnection = useCallback(() => {
    channelRef.current?.close()
    channelRef.current = null
    pcRef.current?.close()
    pcRef.current = null
    setRemotePeerId(null)
    pendingCandidatesRef.current.clear()
  }, [])

  const cleanup = useCallback(() => {
    teardownPeerConnection()
    signalingRef.current?.close()
    signalingRef.current = null
    setSelfPeerId(null)
    selfIdRef.current = null
    setSessionState('disconnected')
  }, [teardownPeerConnection])

  useEffect(() => () => cleanup(), [cleanup])

  /**
   * Create the RTCPeerConnection and wire it to the signaling client.
   *
   * Offer/answer glares are avoided by role assignment: peers discovered
   * before we joined (`polite`) wait for offers; peers joining later
   * (`impolite`) create them.
   */
  const ensurePeerConnection = useCallback(
    (
      signaling: SignalingClient,
      role: 'polite' | 'impolite',
      target?: string,
    ) => {
      if (pcRef.current) return pcRef.current

      appendLog('info', `creating RTCPeerConnection (${role})`)
      const pc = new RTCPeerConnection(RTC_CONFIG)
      pcRef.current = pc
      setSessionState('connecting')
      pc.addEventListener('icecandidate', (ev) => {
        if (!ev.candidate || !target) return
        signaling.send({
          type: 'ice-candidate',
          targetPeerId: target,
          candidate: ev.candidate.toJSON(),
        })
      })

      pc.addEventListener('connectionstatechange', () => {
        appendLog('info', `peer connection state: ${pc.connectionState}`)
        switch (pc.connectionState) {
          case 'failed':
          case 'closed':
            // A hard failure overrides whatever we showed before.
            setSessionState('failed')
            break
          case 'disconnected':
            // May self-recover; if it does, 'connected' below restores state.
            setSessionState((s) => (s === 'connected' ? 'reconnecting' : s))
            break
          case 'connected':
            setSessionState('connected')
            break
        }
      })

      pc.addEventListener('datachannel', (ev) => {
        bindDataChannel(ev.channel)
      })

      if (role === 'impolite' && target) {
        const channel = pc.createDataChannel('jupiter')
        bindDataChannel(channel)

        void (async () => {
          try {
            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            signaling.send({
              type: 'offer',
              targetPeerId: target,
              sdp: pc.localDescription?.sdp ?? '',
            })
            appendLog('signal', `offer sent to ${target}`)
          } catch (err) {
            appendLog('error', `offer failed: ${String(err)}`)
            setSessionState('failed')
          }
        })()
      }

      return pc

      function bindDataChannel(channel: RTCDataChannel) {
        channelRef.current = channel
        channel.addEventListener('open', () => {
          appendLog('data', `datachannel "${channel.label}" open`)
          setSessionState('connected')
        })
        channel.addEventListener('message', (ev) => {
          const text = String(ev.data)
          setLastReceived(text)
          appendLog('data', `received: ${text}`)
          // M1 contract: answer ping with pong.
          if (text.trim() === 'ping') {
            channel.send('pong')
            appendLog('data', 'sent: pong')
          }
        })
        channel.addEventListener('close', () => {
          appendLog('data', 'datachannel closed')
          setSessionState('disconnected')
        })
        channel.addEventListener('error', () => {
          appendLog('error', 'datachannel error')
          // The remote peer went away; the channel is not coming back.
          setSessionState('disconnected')
        })
      }
    },
    [appendLog],
  )

  const handleServerMessage = useCallback(
    (msg: ServerMessage) => {
      const signaling = signalingRef.current
      if (!signaling) return

      switch (msg.type) {
        case 'connected': {
          selfIdRef.current = msg.peerId
          setSelfPeerId(msg.peerId)
          existingPeersRef.current = new Set(msg.peers)
          appendLog(
            'info',
            msg.peers.length > 0
              ? `joined as ${msg.peerId}; room has ${msg.peers.length} peer(s)`
              : `joined as ${msg.peerId}; room is empty, waiting for a peer`,
          )
          if (msg.peers.length > 0) {
            // We are the newer peer: we will send the offer to the first
            // available peer once gathering begins.
            ensurePeerConnection(signaling, 'impolite', msg.peers[0])
          } else {
            setSessionState('signaling')
          }
          break
        }

        case 'peer-joined': {
          appendLog('info', `peer ${msg.peerId} joined`)
          // The joining peer sends the offer; we only prepare to answer.
          ensurePeerConnection(signaling, 'polite', msg.peerId)
          break
        }

        case 'peer-left': {
          appendLog('info', `peer ${msg.peerId} left`)
          if (msg.peerId === remotePeerId) {
            teardownPeerConnection()
            setSessionState('signaling')
          }
          break
        }

        case 'offer': {
          appendLog('signal', `offer from ${msg.fromPeerId}`)
          setRemotePeerId(msg.fromPeerId)
          const pc = ensurePeerConnection(
            signaling,
            'polite',
            msg.fromPeerId,
          )
          void (async () => {
            try {
              await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp })
              flushCandidates(msg.fromPeerId, pc)
              const answer = await pc.createAnswer()
              await pc.setLocalDescription(answer)
              signaling.send({
                type: 'answer',
                targetPeerId: msg.fromPeerId,
                sdp: pc.localDescription?.sdp ?? '',
              })
              appendLog('signal', `answer sent to ${msg.fromPeerId}`)
            } catch (err) {
              appendLog('error', `answer failed: ${String(err)}`)
              setSessionState('failed')
            }
          })()
          break
        }

        case 'answer': {
          appendLog('signal', `answer from ${msg.fromPeerId}`)
          setRemotePeerId(msg.fromPeerId)
          const pc = pcRef.current
          if (!pc) return
          void (async () => {
            try {
              await pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp })
              flushCandidates(msg.fromPeerId, pc)
            } catch (err) {
              appendLog('error', `remote answer failed: ${String(err)}`)
            }
          })()
          break
        }

        case 'ice-candidate': {
          const pc = pcRef.current
          if (!pc || !pc.remoteDescription) {
            const queue = pendingCandidatesRef.current.get(msg.fromPeerId) ?? []
            queue.push(msg.candidate)
            pendingCandidatesRef.current.set(msg.fromPeerId, queue)
            return
          }
          void pc.addIceCandidate(msg.candidate).catch((err) => {
            appendLog('error', `addIceCandidate failed: ${String(err)}`)
          })
          break
        }

        case 'room-full': {
          appendLog('error', 'room is full')
          setSessionState('failed')
          break
        }

        case 'room-closed': {
          appendLog('error', 'room closed')
          cleanup()
          break
        }

        case 'error': {
          appendLog('error', `${msg.code}: ${msg.message}`)
          break
        }
      }
    },
    [
      appendLog,
      cleanup,
      ensurePeerConnection,
      remotePeerId,
      teardownPeerConnection,
    ],
  )

  function flushCandidates(fromPeerId: string, pc: RTCPeerConnection) {
    const queued = pendingCandidatesRef.current.get(fromPeerId) ?? []
    for (const c of queued) {
      void pc.addIceCandidate(c).catch(() => {})
    }
    pendingCandidatesRef.current.delete(fromPeerId)
  }

  const join = useCallback(
    async (id: string) => {
      if (signalingRef.current) {
        appendLog('error', 'already in a session')
        return
      }
      const normalized = id.toUpperCase()
      setRoomId(normalized)
      setLastReceived(null)
      const url = signalingUrl(apiBaseUrl, normalized)
      appendLog('info', `connecting signaling to ${url}`)
      const signaling = new SignalingClient(url, {
        onMessage: handleServerMessage,
        onStatus: (status) => {
          appendLog(
            status === 'error' ? 'error' : 'info',
            `signaling: ${status}`,
          )
          if (status === 'closed') {
            setSessionState((s) => (s === 'connected' ? 'disconnected' : s))
          }
        },
      })
      signalingRef.current = signaling
      signaling.connect()
    },
    [apiBaseUrl, appendLog, handleServerMessage],
  )

  const createAndJoin = useCallback(async () => {
    try {
      const { roomId: id } = await createRoom(apiBaseUrl)
      appendLog('info', `room created: ${id}`)
      await join(id)
    } catch (err) {
      appendLog('error', `could not create room: ${String(err)}`)
    }
  }, [apiBaseUrl, appendLog, join])

  const sendPing = useCallback(() => {
    const channel = channelRef.current
    if (!channel || channel.readyState !== 'open') {
      appendLog('error', 'no open datachannel')
      return
    }
    channel.send('ping')
    appendLog('data', 'sent: ping')
  }, [appendLog])

  const leave = useCallback(() => {
    signalingRef.current?.send({ type: 'leave' })
    cleanup()
  }, [cleanup])

  return useMemo(
    () => ({
      sessionState,
      selfPeerId,
      remotePeerId,
      roomId,
      log,
      lastReceived,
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
      join,
      createAndJoin,
      sendPing,
      leave,
    ],
  )
}
