/**
 * Signaling client for Jupiter rooms.
 *
 * Mirrors the server protocol in api/src/schemas/signaling.ts:
 * a discriminated union on `type`, validated on the server side with Zod.
 *
 * This is transport only — it knows nothing about WebRTC. The peer session
 * layer consumes these events and drives RTCPeerConnection.
 */

export type SignalMessage =
  | { type: 'offer'; targetPeerId: string; sdp: string }
  | { type: 'answer'; targetPeerId: string; sdp: string }
  | {
      type: 'ice-candidate'
      targetPeerId: string
      candidate: RTCIceCandidateInit
    }
  | { type: 'peer-ready' }
  | { type: 'leave' }

export type ServerMessage =
  | { type: 'connected'; peerId: string; peers: string[] }
  | { type: 'peer-joined'; peerId: string }
  | { type: 'peer-left'; peerId: string }
  | { type: 'room-full' }
  | { type: 'room-closed' }
  | { type: 'offer'; fromPeerId: string; sdp: string }
  | { type: 'answer'; fromPeerId: string; sdp: string }
  | {
      type: 'ice-candidate'
      fromPeerId: string
      candidate: RTCIceCandidateInit
    }
  | { type: 'error'; code: string; message: string }

export type SignalingStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'closed'
  | 'error'

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void
  onStatus: (status: SignalingStatus) => void
}

export class SignalingClient {
  private ws: WebSocket | null = null
  private readonly url: string
  private readonly handlers: SignalingHandlers

  constructor(url: string, handlers: SignalingHandlers) {
    this.url = url
    this.handlers = handlers
  }

  connect(): void {
    this.handlers.onStatus('connecting')
    const ws = new WebSocket(this.url)
    this.ws = ws

    ws.addEventListener('open', () => {
      this.handlers.onStatus('connected')
    })

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage
        this.handlers.onMessage(msg)
      } catch {
        // Non-JSON frame: ignore, the server never sends those.
      }
    })

    ws.addEventListener('close', () => {
      if (this.ws === ws) {
        this.ws = null
        this.handlers.onStatus('closed')
      }
    })

    ws.addEventListener('error', () => {
      if (this.ws === ws) {
        this.handlers.onStatus('error')
      }
    })
  }

  send(message: SignalMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(message))
    return true
  }

  close(): void {
    const ws = this.ws
    this.ws = null
    ws?.close(1000, 'client leaving')
  }
}

/** Build the signaling WS URL for a room from the current page location. */
export function signalingUrl(baseUrl: string, roomId: string): string {
  const base = new URL(baseUrl)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  base.pathname = `/rooms/${roomId}/socket`
  return base.toString()
}

/** Create a room via the control-plane HTTP API. */
export async function createRoom(
  baseUrl: string,
): Promise<{ roomId: string; joinUrl: string }> {
  const res = await fetch(new URL('/rooms', baseUrl), { method: 'POST' })
  if (!res.ok) throw new Error(`create room failed: ${res.status}`)
  return res.json()
}
