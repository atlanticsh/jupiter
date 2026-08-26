import { z } from 'zod'

/** Transport-only signaling client. WebRTC state lives in usePeerSession. */

const MAX_SDP_BYTES = 64 * 1024
const MAX_ICE_CANDIDATE_BYTES = 8 * 1024
const MAX_DISCOVERY_PEERS = 1024
const encoder = new TextEncoder()

const roomIdSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/)
const peerIdSchema = z.string().regex(/^peer_[A-HJ-NP-Z2-9]{16}$/)
const utf8Within = (maximum: number) => (value: string) =>
  encoder.encode(value).byteLength <= maximum

const sdpSchema = z.string().refine(utf8Within(MAX_SDP_BYTES), {
  message: `SDP exceeds ${MAX_SDP_BYTES} UTF-8 bytes`,
})

const iceCandidateSchema = z
  .object({
    candidate: z.string().refine(utf8Within(MAX_ICE_CANDIDATE_BYTES)),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().nonnegative().max(65_535).nullable().optional(),
    usernameFragment: z.string().max(256).nullable().optional(),
  })
  .strict()
  .refine(
    (candidate) =>
      encoder.encode(JSON.stringify(candidate)).byteLength <= MAX_ICE_CANDIDATE_BYTES,
    { message: `ICE candidate exceeds ${MAX_ICE_CANDIDATE_BYTES} UTF-8 bytes` },
  )

const signalMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('offer'), targetPeerId: peerIdSchema, sdp: sdpSchema }).strict(),
  z.object({ type: z.literal('answer'), targetPeerId: peerIdSchema, sdp: sdpSchema }).strict(),
  z
    .object({
      type: z.literal('ice-candidate'),
      targetPeerId: peerIdSchema,
      candidate: iceCandidateSchema,
    })
    .strict(),
  z.object({ type: z.literal('leave') }).strict(),
])

export type SignalMessage = z.infer<typeof signalMessageSchema>

const serverMessageSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('connected'),
      peerId: peerIdSchema,
      peers: z.array(peerIdSchema).max(MAX_DISCOVERY_PEERS),
    })
    .strict(),
  z.object({ type: z.literal('peer-joined'), peerId: peerIdSchema }).strict(),
  z.object({ type: z.literal('peer-left'), peerId: peerIdSchema }).strict(),
  z.object({ type: z.literal('room-closed') }).strict(),
  z.object({ type: z.literal('offer'), fromPeerId: peerIdSchema, sdp: sdpSchema }).strict(),
  z.object({ type: z.literal('answer'), fromPeerId: peerIdSchema, sdp: sdpSchema }).strict(),
  z
    .object({
      type: z.literal('ice-candidate'),
      fromPeerId: peerIdSchema,
      candidate: iceCandidateSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('error'),
      code: z.string().min(1).max(64),
      message: z.string().min(1).max(512),
    })
    .strict(),
])

export type ServerMessage = z.infer<typeof serverMessageSchema>

const createRoomResponseSchema = z
  .object({
    roomId: roomIdSchema,
    joinUrl: z.url(),
  })
  .strict()

export type SignalingStatus = 'idle' | 'connecting' | 'connected' | 'closed' | 'error'

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void
  onStatus: (status: SignalingStatus) => void
  onProtocolError?: (message: string) => void
}

export class SignalingClient {
  private ws: WebSocket | null = null

  constructor(
    private readonly url: string,
    private readonly handlers: SignalingHandlers,
  ) {}

  connect(): Promise<void> {
    if (this.ws !== null) return Promise.reject(new Error('signaling is already connecting'))

    this.handlers.onStatus('connecting')
    let ws: WebSocket
    try {
      ws = new WebSocket(this.url)
    } catch (error) {
      this.handlers.onStatus('error')
      return Promise.reject(error)
    }
    this.ws = ws

    return new Promise((resolve, reject) => {
      let opened = false
      let settled = false

      const resolveOnce = () => {
        if (settled) return
        settled = true
        resolve()
      }
      const rejectBeforeOpen = (reason: string) => {
        if (opened || settled) return
        settled = true
        reject(new Error(`signaling ${reason} before opening`))
      }

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return
        opened = true
        this.handlers.onStatus('connected')
        resolveOnce()
      })

      ws.addEventListener('message', (event) => {
        if (this.ws !== ws) return
        if (typeof event.data !== 'string') {
          this.handlers.onProtocolError?.('server sent a non-text signaling frame')
          return
        }

        let value: unknown
        try {
          value = JSON.parse(event.data)
        } catch {
          this.handlers.onProtocolError?.('server sent malformed signaling JSON')
          return
        }

        const parsed = serverMessageSchema.safeParse(value)
        if (!parsed.success) {
          this.handlers.onProtocolError?.('server sent an invalid signaling message')
          return
        }
        this.handlers.onMessage(parsed.data)
      })

      ws.addEventListener('close', () => {
        rejectBeforeOpen('closed')
        if (this.ws !== ws) return
        this.ws = null
        this.handlers.onStatus('closed')
      })

      ws.addEventListener('error', () => {
        rejectBeforeOpen('errored')
        if (this.ws === ws) this.handlers.onStatus('error')
      })
    })
  }

  send(message: SignalMessage): boolean {
    const parsed = signalMessageSchema.safeParse(message)
    if (!parsed.success) {
      this.handlers.onProtocolError?.('refused to send an invalid signaling message')
      return false
    }
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(parsed.data))
    return true
  }

  close(): void {
    const ws = this.ws
    if (ws === null) return
    this.ws = null
    this.handlers.onStatus('closed')
    if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) {
      ws.close(1000, 'client leaving')
    }
  }
}

function apiEndpointUrl(baseUrl: string, path: string): URL {
  const origin = typeof location === 'undefined' ? 'http://127.0.0.1' : location.origin
  const base = new URL(baseUrl, origin)
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/`
  base.search = ''
  base.hash = ''
  return new URL(path.replace(/^\/+/, ''), base)
}

/** Build the signaling WS URL for a room, attaching the capability token. */
export function signalingUrl(baseUrl: string, roomId: string, joinToken?: string | null): string {
  const url = apiEndpointUrl(baseUrl, `rooms/${roomIdSchema.parse(roomId)}/socket`)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (joinToken) url.searchParams.set('token', joinToken)
  return url.toString()
}

/** Create a room via the control-plane HTTP API and validate the response. */
export async function createRoom(
  baseUrl: string,
): Promise<{ roomId: string; joinUrl: string }> {
  const response = await fetch(apiEndpointUrl(baseUrl, 'rooms'), { method: 'POST' })
  if (!response.ok) throw new Error(`create room failed: ${response.status}`)

  const parsed = createRoomResponseSchema.safeParse(await response.json())
  if (!parsed.success) throw new Error('invalid create room response')
  return parsed.data
}
