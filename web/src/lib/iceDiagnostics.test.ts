import { describe, expect, it, vi } from 'vitest'
import {
  createIceDiagnostics,
  sanitizeCandidateType,
} from './iceDiagnostics'

function statsReport(entries: Record<string, Record<string, unknown>>) {
  return {
    forEach(callback: (entry: Record<string, unknown>) => void) {
      for (const entry of Object.values(entries)) callback(entry)
    },
  }
}

describe('candidate-type sanitization', () => {
  it('maps only the known candidate types', () => {
    expect(sanitizeCandidateType('host')).toBe('host')
    expect(sanitizeCandidateType('srflx')).toBe('srflx')
    expect(sanitizeCandidateType('prflx')).toBe('prflx')
    expect(sanitizeCandidateType('relay')).toBe('relay')
  })

  it('reduces anything unknown to "unknown" instead of passing it through', () => {
    expect(sanitizeCandidateType(undefined)).toBe('unknown')
    expect(sanitizeCandidateType('')).toBe('unknown')
    expect(sanitizeCandidateType('host 192.168.0.1')).toBe('unknown')
  })
})

describe('ICE diagnostics sampler', () => {
  it('exposes sanitized fields only and never a raw candidate or address', async () => {
    const report = statsReport({
      pair: {
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
        currentRoundTripTime: 0.042,
        localCandidateId: 'local-1',
        remoteCandidateId: 'remote-1',
      },
      local: {
        id: 'local-1',
        type: 'local-candidate',
        candidateType: 'srflx',
        ip: '203.0.113.7',
        port: 51000,
      },
      remote: {
        id: 'remote-1',
        type: 'remote-candidate',
        candidateType: 'host',
        ip: '192.168.1.20',
      },
      inbound: { type: 'inbound-rtp', bytesReceived: 512 },
    })

    const diagnostics = createIceDiagnostics({
      iceConnectionState: 'connected',
      connectionState: 'connected',
      getStats: async () => report,
    } as unknown as RTCPeerConnection)
    const snapshot = await await_ice_snapshot(diagnostics)
    expect(snapshot).toEqual({
      iceState: 'connected',
      connectionState: 'connected',
      selectedLocalType: 'srflx',
      selectedRemoteType: 'host',
      rttMs: 42,
    })
    expect(JSON.stringify(snapshot)).not.toMatch(/203\.0\.113\.7|192\.168\.1\.20|51000/)
  })

  it('reports nulls while no pair is selected yet', async () => {
    const report = statsReport({
      local: { type: 'local-candidate', candidateType: 'host' },
    })

    const diagnostics = createIceDiagnostics({ getStats: async () => report } as unknown as RTCPeerConnection)
    const snapshot = await await_ice_snapshot(diagnostics)

    expect(snapshot.selectedLocalType).toBeNull()
    expect(snapshot.selectedRemoteType).toBeNull()
    expect(snapshot.rttMs).toBeNull()
  })

  it('keeps sampling after getStats throws once', async () => {
    let calls = 0
    const pc = {
      getStats: vi.fn(async () => {
        calls += 1
        if (calls === 1) throw new Error('transient')
        return statsReport({})
      }),
    } as unknown as RTCPeerConnection

    const diagnostics = createIceDiagnostics(pc)

    expect(await diagnostics.sample()).toBeNull()

    const recovered = await diagnostics.sample()
    expect(recovered).not.toBeNull()
    expect(recovered?.rttMs).toBeNull()
  })
})

/** The sampler is async; small helper keeps the tests flat. */
async function await_ice_snapshot(diagnostics: ReturnType<typeof createIceDiagnostics>) {
  const snapshot = await diagnostics.sample()
  expect(snapshot).not.toBeNull()
  return snapshot!
}
