import { exports } from 'cloudflare:workers'
import { describe, it, expect, beforeEach } from 'vitest'

type Json = Record<string, unknown>

async function json(res: Response): Promise<Json> {
  return (await res.json()) as Json
}

/**
 * HTTP surface tests for M0: health, room creation, room status and
 * input validation. These run inside the Workers runtime via the
 * vitest-pool-workers integration.
 */

const worker = exports.default
const API_BASE = 'http://example.com/api/v1'

async function createRoom(): Promise<{ roomId: string; joinUrl: string }> {
  const res = await worker.fetch(`${API_BASE}/rooms`, { method: 'POST' })
  expect(res.status).toBe(201)
  return (await res.json()) as { roomId: string; joinUrl: string }
}

describe('GET /api/v1/health', () => {
  it('returns ok', async () => {
    const res = await worker.fetch(`${API_BASE}/health`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
  })
})

describe('POST /api/v1/rooms', () => {
  it('creates a room with a shareable random ID and join URL', async () => {
    const room = await createRoom()
    expect(room.roomId).toMatch(/^[A-Z2-9]{8}$/)
    expect(room.joinUrl).toBe(`http://example.com/join/${room.roomId}`)
  })

  it('generates distinct IDs across calls', async () => {
    const a = await createRoom()
    const b = await createRoom()
    expect(a.roomId).not.toBe(b.roomId)
  })
})

describe('GET /api/v1/rooms/:roomId', () => {
  let roomId: string
  beforeEach(async () => {
    ;({ roomId } = await createRoom())
  })

  it('reports an empty active room without leaking internal state', async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/${roomId}`)
    expect(res.status).toBe(200)
    const body = await json(res)
    expect(body).toEqual({
      roomId,
      status: 'active',
      peerCount: 0,
      maxPeers: 5,
    })
    // No SDP/ICE/internal fields.
    expect(Object.keys(body)).toEqual(['roomId', 'status', 'peerCount', 'maxPeers'])
  })

  it('accepts lowercase room IDs (case-insensitive)', async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/${roomId.toLowerCase()}`)
    expect(res.status).toBe(200)
    expect((await json(res)).roomId).toBe(roomId)
  })

  it('rejects malformed room IDs with a typed error', async () => {
    for (const bad of ['short', 'WAYTOOLONGID', 'has-0-and-o', 'not-a-room!']) {
      const res = await worker.fetch(`${API_BASE}/rooms/${bad}`)
      expect(res.status).toBe(400)
      const body = (await json(res)).error as Json
      expect(body.code).toBe('INVALID_MESSAGE')
    }
  })

  it('returns ROOM_NOT_FOUND for a well-formed ID that was never created', async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/ZZZZZZZZ`)
    expect(res.status).toBe(404)
    expect(((await json(res)).error as Json).code).toBe('ROOM_NOT_FOUND')
  })
})

describe('unknown routes', () => {
  it('responds with a typed 404', async () => {
    const res = await worker.fetch('http://example.com/nope')
    expect(res.status).toBe(404)
    expect(((await json(res)).error as Json).code).toBe('NOT_FOUND')
  })

  it('does not expose unversioned API routes', async () => {
    const res = await worker.fetch('http://example.com/health')
    expect(res.status).toBe(404)
    expect(((await json(res)).error as Json).code).toBe('NOT_FOUND')
  })
})
