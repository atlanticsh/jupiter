import { describe, expect, it, vi } from 'vitest'
import { PeerLinkManager } from './peerLinkManager'

describe('PeerLinkManager M1 isolation', () => {
  it('ignores ICE from a peer that has no selected M1 link', () => {
    const log = vi.fn()
    const send = vi.fn(() => true)
    const onChange = vi.fn()
    const manager = new PeerLinkManager({
      send,
      log,
      onData: vi.fn(),
      onChange,
      onReconnecting: vi.fn(),
    })

    manager.acceptCandidate('peer_ABCDEFGHJKLMNPQR', {
      candidate: 'candidate:1 1 udp 1 192.0.2.1 50000 typ host',
    })

    expect(send).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith(
      'info',
      'ignored ICE candidate from inactive peer peer_ABCDEFGHJKLMNPQR',
    )
  })
})
