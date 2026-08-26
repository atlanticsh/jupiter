import { describe, expect, it } from 'vitest'
import {
  CONNECTION_TIMEOUT_MS,
  ICE_RESTART_LIMIT,
  MAX_ICE_GATHERING_WAIT_MS,
  RESTART_BACKOFF_BASE_MS,
  STUN_SERVERS,
  connectionTimeoutMs,
} from './connectionConfig'

describe('M2 connection policy', () => {
  it('discovers public candidates through Google STUN', () => {
    expect(STUN_SERVERS.length).toBeGreaterThan(0)
    for (const server of STUN_SERVERS) {
      expect(server.urls).toMatch(/^stun:[a-z0-9.-]+:\d+$/)
      expect(server.urls).not.toMatch(/turn:/i)
    }
  })

  it('keeps M2 direct-only: no TURN servers leak into the config', () => {
    expect(JSON.stringify(STUN_SERVERS)).not.toContain('turn')
  })

  it('bounds ICE gathering so host-candidate-only LANs still connect fast', () => {
    expect(MAX_ICE_GATHERING_WAIT_MS).toBeGreaterThan(0)
    expect(MAX_ICE_GATHERING_WAIT_MS).toBeLessThanOrEqual(5_000)
  })

  it('fails a stalled handshake inside the milestone timeout budget', () => {
    expect(CONNECTION_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000)
    expect(CONNECTION_TIMEOUT_MS).toBeLessThanOrEqual(30_000)
    expect(connectionTimeoutMs()).toBe(CONNECTION_TIMEOUT_MS)
  })

  it('allows only a bounded number of ICE restarts per session', () => {
    expect(ICE_RESTART_LIMIT).toBeGreaterThanOrEqual(1)
    expect(ICE_RESTART_LIMIT).toBeLessThanOrEqual(3)
    expect(RESTART_BACKOFF_BASE_MS).toBeGreaterThan(0)
  })
})
