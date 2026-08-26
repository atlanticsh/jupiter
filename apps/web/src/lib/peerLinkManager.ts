import type { SignalMessage } from './signaling'
import {
  CONNECTION_TIMEOUT_MS,
  ICE_RESTART_LIMIT,
  RESTART_BACKOFF_BASE_MS,
  STUN_SERVERS,
} from './connectionConfig'
import { createIceDiagnostics, type IceDiagnosticsSnapshot } from './iceDiagnostics'

export type PeerLogKind = 'info' | 'signal' | 'data' | 'error'

export interface PeerLinkSnapshot {
  primaryPeerId: string | null
  linkCount: number
  openLinkCount: number
}

export type ConnectionDiagnostics = IceDiagnosticsSnapshot

interface PeerLinkCallbacks {
  send: (message: SignalMessage) => boolean
  log: (kind: PeerLogKind, text: string) => void
  onData: (text: string) => void
  onChange: (snapshot: PeerLinkSnapshot) => void
  onReconnecting: () => void
  onDiagnostics?: (peerId: string, snapshot: ConnectionDiagnostics | null) => void
}

interface PeerLink {
  peerId: string
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  pendingCandidates: RTCIceCandidateInit[]
  operations: Promise<void>
  closed: boolean
  restarts: number
  handshakeTimer: ReturnType<typeof setTimeout> | null
  restartTimer: ReturnType<typeof setTimeout> | null
  diagnosticsTimer: ReturnType<typeof setInterval> | null
}

const RTC_CONFIG: RTCConfiguration = { iceServers: [...STUN_SERVERS] }
const MAX_PENDING_CANDIDATES_PER_PEER = 256
const DIAGNOSTICS_SAMPLE_INTERVAL_MS = 2_000

/**
 * Owns the browser WebRTC objects for the current M1 session.
 *
 * M1 deliberately permits at most one active remote link. Additional room
 * participants remain in signaling until exactly two peers remain; the room
 * itself has no participant cap.
 */
export class PeerLinkManager {
  private readonly links = new Map<string, PeerLink>()
  private closed = false

  constructor(private readonly callbacks: PeerLinkCallbacks) {}

  hasActiveLink(): boolean {
    return [...this.links.values()].some((link) => !link.closed)
  }

  ensure(peerId: string, initiator: boolean): PeerLink | null {
    if (this.closed) return null
    const existing = this.links.get(peerId)
    if (existing && !existing.closed) return existing

    const activePeer = [...this.links.values()].find((link) => !link.closed)
    if (activePeer) {
      this.callbacks.log(
        'info',
        `M1 isolated ${peerId}; active two-peer link is ${activePeer.peerId}`,
      )
      return null
    }

    const pc = new RTCPeerConnection(RTC_CONFIG)
    const link: PeerLink = {
      peerId,
      pc,
      channel: null,
      pendingCandidates: [],
      operations: Promise.resolve(),
      closed: false,
      restarts: 0,
      handshakeTimer: null,
      restartTimer: null,
      diagnosticsTimer: null,
    }
    this.links.set(peerId, link)
    this.callbacks.log('info', `creating RTCPeerConnection with ${peerId}`)
    this.notify()

    this.startHandshakePolicy(link)
    this.startDiagnosticsSampling(link)

    pc.addEventListener('icecandidate', (event) => {
      if (!this.isCurrent(link) || !event.candidate) return
      this.callbacks.send({
        type: 'ice-candidate',
        targetPeerId: peerId,
        candidate: {
          ...event.candidate.toJSON(),
          candidate: event.candidate.candidate,
        },
      })
    })

    pc.addEventListener('connectionstatechange', () => {
      if (!this.isCurrent(link)) return
      this.callbacks.log('info', `peer ${peerId} connection state: ${pc.connectionState}`)
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.remove(peerId)
      } else if (pc.connectionState === 'disconnected' && this.snapshot().openLinkCount === 0) {
        this.callbacks.onReconnecting()
      }
    })

    pc.addEventListener('datachannel', (event) => {
      if (this.isCurrent(link)) this.bindChannel(link, event.channel)
    })

    if (initiator) {
      this.bindChannel(link, pc.createDataChannel('jupiter'))
      void this.enqueue(link, async () => {
        const offer = await pc.createOffer()
        if (!this.isCurrent(link)) return
        await pc.setLocalDescription(offer)
        if (!this.isCurrent(link)) return
        this.callbacks.send({
          type: 'offer',
          targetPeerId: peerId,
          sdp: pc.localDescription?.sdp ?? '',
        })
        this.callbacks.log('signal', `offer sent to ${peerId}`)
      }).catch((error) => this.reportFailure(link, 'offer', error))
    }

    return link
  }

  acceptOffer(peerId: string, sdp: string): void {
    this.callbacks.log('signal', `offer from ${peerId}`)
    const link = this.ensure(peerId, false)
    if (!link) return
    void this.enqueue(link, async () => {
      if (link.pc.signalingState !== 'stable') {
        await link.pc.setLocalDescription({ type: 'rollback' })
      }
      await link.pc.setRemoteDescription({ type: 'offer', sdp })
      await this.flushCandidates(link)
      const answer = await link.pc.createAnswer()
      if (!this.isCurrent(link)) return
      await link.pc.setLocalDescription(answer)
      if (!this.isCurrent(link)) return
      this.callbacks.send({
        type: 'answer',
        targetPeerId: peerId,
        sdp: link.pc.localDescription?.sdp ?? '',
      })
      this.callbacks.log('signal', `answer sent to ${peerId}`)
    }).catch((error) => this.reportFailure(link, 'answer', error))
  }

  acceptAnswer(peerId: string, sdp: string): void {
    this.callbacks.log('signal', `answer from ${peerId}`)
    const link = this.links.get(peerId)
    if (!link) {
      this.callbacks.log('error', `ignored answer from unknown peer ${peerId}`)
      return
    }
    void this.enqueue(link, async () => {
      if (link.pc.signalingState !== 'have-local-offer') return
      await link.pc.setRemoteDescription({ type: 'answer', sdp })
      await this.flushCandidates(link)
    }).catch((error) => this.reportFailure(link, 'remote answer', error))
  }

  acceptCandidate(peerId: string, candidate: RTCIceCandidateInit): void {
    const link = this.links.get(peerId)
    if (!link || link.closed) {
      this.callbacks.log('info', `ignored ICE candidate from inactive peer ${peerId}`)
      return
    }
    void this.enqueue(link, async () => {
      if (!link.pc.remoteDescription) {
        if (link.pendingCandidates.length >= MAX_PENDING_CANDIDATES_PER_PEER) {
          throw new Error('pending ICE candidate limit exceeded')
        }
        link.pendingCandidates.push(candidate)
        return
      }
      await link.pc.addIceCandidate(candidate)
    }).catch((error) => this.reportFailure(link, 'ICE candidate', error))
  }

  remove(peerId: string, reason?: string): void {
    const link = this.links.get(peerId)
    if (!link) return

    this.links.delete(peerId)
    link.closed = true
    link.pendingCandidates.length = 0
    this.stopHandshakePolicy(link)
    this.stopDiagnosticsSampling(link)
    if (reason) this.callbacks.log('info', `${reason}: ${peerId}`)

    try {
      link.channel?.close()
    } catch {
      // Closing an already-closed browser object is harmless.
    }
    link.channel = null
    try {
      link.pc.close()
    } catch {
      // Closing an already-closed browser object is harmless.
    }
    this.notify()
  }

  sendPing(): boolean {
    const link = [...this.links.values()].find(
      (candidate) => !candidate.closed && candidate.channel?.readyState === 'open',
    )
    if (!link?.channel) return false
    link.channel.send('ping')
    this.callbacks.log('data', `sent to ${link.peerId}: ping`)
    return true
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    for (const peerId of [...this.links.keys()]) this.remove(peerId)
    this.notify()
  }

  private bindChannel(link: PeerLink, channel: RTCDataChannel): void {
    if (!this.isCurrent(link)) {
      channel.close()
      return
    }
    if (link.channel && link.channel !== channel) link.channel.close()
    link.channel = channel

    channel.addEventListener('open', () => {
      if (!this.isCurrent(link) || link.channel !== channel) return
      this.callbacks.log('data', `datachannel "${channel.label}" open with ${link.peerId}`)
      this.stopHandshakePolicy(link)
      this.notify()
    })

    channel.addEventListener('message', (event) => {
      if (!this.isCurrent(link) || link.channel !== channel) return
      const text = String(event.data)
      this.callbacks.onData(text)
      this.callbacks.log('data', `received from ${link.peerId}: ${text}`)
      if (text.trim() === 'ping' && channel.readyState === 'open') {
        channel.send('pong')
        this.callbacks.log('data', `sent to ${link.peerId}: pong`)
      }
    })

    channel.addEventListener('close', () => {
      if (!this.isCurrent(link) || link.channel !== channel) return
      this.callbacks.log('data', `datachannel closed with ${link.peerId}`)
      this.remove(link.peerId)
    })

    channel.addEventListener('error', () => {
      if (!this.isCurrent(link) || link.channel !== channel) return
      this.callbacks.log('error', `datachannel error with ${link.peerId}`)
      this.remove(link.peerId)
    })
  }

  private enqueue(link: PeerLink, operation: () => Promise<void>): Promise<void> {
    const next = link.operations.then(async () => {
      if (!this.isCurrent(link)) return
      await operation()
    })
    link.operations = next.catch(() => {})
    return next
  }

  private async flushCandidates(link: PeerLink): Promise<void> {
    const candidates = link.pendingCandidates.splice(0)
    for (const candidate of candidates) {
      if (!this.isCurrent(link)) return
      await link.pc.addIceCandidate(candidate)
    }
  }

  private reportFailure(link: PeerLink, action: string, error: unknown): void {
    if (!this.isCurrent(link)) return
    this.callbacks.log('error', `${action} with ${link.peerId} failed: ${String(error)}`)
    this.remove(link.peerId)
  }

  private isCurrent(link: PeerLink): boolean {
    return !this.closed && !link.closed && this.links.get(link.peerId) === link
  }

  /**
   * M2 handshake policy: if the DataChannel has not opened within the
   * connection budget, attempt an ICE restart with exponential backoff, at
   * most ICE_RESTART_LIMIT times; then fail predictably. Opening the channel
   * cancels everything.
   */
  private startHandshakePolicy(link: PeerLink): void {
    this.scheduleHandshakeCheck(link, CONNECTION_TIMEOUT_MS)
  }

  private scheduleHandshakeCheck(link: PeerLink, delayMs: number): void {
    link.handshakeTimer = setTimeout(() => {
      link.handshakeTimer = null
      if (!this.isCurrent(link)) return
      if (link.channel?.readyState === 'open') return

      if (link.restarts >= ICE_RESTART_LIMIT) {
        this.callbacks.log(
          'error',
          `connection attempts exhausted with ${link.peerId} after ${link.restarts} ICE restart(s)`,
        )
        this.remove(link.peerId)
        return
      }

      link.restarts += 1
      const attempt = link.restarts
      const backoff = Math.min(RESTART_BACKOFF_BASE_MS * 2 ** attempt, delayMs)
      this.callbacks.log(
        'info',
        `connection stalled with ${link.peerId}; ICE restart ${attempt}/${ICE_RESTART_LIMIT} in ${backoff}ms`,
      )
      link.restartTimer = setTimeout(() => {
        link.restartTimer = null
        if (!this.isCurrent(link)) return
        void this.enqueue(link, async () => {
          await link.pc.setLocalDescription(await link.pc.createOffer({ iceRestart: true }))
          this.callbacks.send({
            type: 'offer',
            targetPeerId: link.peerId,
            sdp: link.pc.localDescription?.sdp ?? '',
          })
          this.callbacks.log('signal', `ICE restart offer sent to ${link.peerId}`)
        }).catch((error) => this.reportFailure(link, 'ICE restart', error))
        this.scheduleHandshakeCheck(link, CONNECTION_TIMEOUT_MS)
      }, backoff)
    }, delayMs)
  }

  private stopHandshakePolicy(link: PeerLink): void {
    if (link.handshakeTimer !== null) {
      clearTimeout(link.handshakeTimer)
      link.handshakeTimer = null
    }
    if (link.restartTimer !== null) {
      clearTimeout(link.restartTimer)
      link.restartTimer = null
    }
  }

  /** Periodic sanitized diagnostics for the diagnostics UI and logs. */
  private startDiagnosticsSampling(link: PeerLink): void {
    const diagnostics = createIceDiagnostics(link.pc)
    const push = async () => {
      if (!this.isCurrent(link)) return
      try {
        const snapshot = await diagnostics.sample()
        if (this.isCurrent(link)) this.callbacks.onDiagnostics?.(link.peerId, snapshot)
      } catch {
        // Diagnostics must never disturb the session.
      }
    }
    void push()
    link.diagnosticsTimer = setInterval(push, DIAGNOSTICS_SAMPLE_INTERVAL_MS)
  }

  private stopDiagnosticsSampling(link: PeerLink): void {
    if (link.diagnosticsTimer !== null) {
      clearInterval(link.diagnosticsTimer)
      link.diagnosticsTimer = null
    }
    this.callbacks.onDiagnostics?.(link.peerId, null)
  }

  private snapshot(): PeerLinkSnapshot {
    const links = [...this.links.values()].filter((link) => !link.closed)
    const openLinks = links.filter((link) => link.channel?.readyState === 'open')
    return {
      primaryPeerId: (openLinks[0] ?? links[0])?.peerId ?? null,
      linkCount: links.length,
      openLinkCount: openLinks.length,
    }
  }

  private notify(): void {
    this.callbacks.onChange(this.snapshot())
  }
}
