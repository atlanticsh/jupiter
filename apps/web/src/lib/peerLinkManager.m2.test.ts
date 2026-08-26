import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PeerLinkManager } from './peerLinkManager'
import type { SignalMessage } from './signaling'
import {
  CONNECTION_TIMEOUT_MS,
  ICE_RESTART_LIMIT,
  STUN_SERVERS,
} from './connectionConfig'

type Callbacks = ConstructorParameters<typeof PeerLinkManager>[0]

function makeCallbacks() {
  return {
    send: vi.fn((_message: SignalMessage) => true),
    log: vi.fn(),
    onData: vi.fn(),
    onChange: vi.fn(),
    onReconnecting: vi.fn(),
    onDiagnostics: vi.fn(),
  }
}

class FakeDataChannel extends EventTarget {
  readyState: RTCDataChannelState = 'connecting'
  label = 'jupiter'
  sent: string[] = []
  send(data: string) {
    this.sent.push(data)
  }
}

class FakePeerConnection extends EventTarget {
  static lastConfig: RTCConfiguration | undefined

  connectionState: RTCPeerConnectionState = 'new'
  iceConnectionState: RTCIceConnectionState = 'new'
  signalingState: RTCSignalingState = 'stable'
  localDescription: RTCSessionDescription | null = null
  remoteDescription: RTCSessionDescription | null = null

  createdChannels: FakeDataChannel[] = []
  restarts = 0
  rollbacks = 0
  setRemoteCalls: Array<Partial<RTCSessionDescriptionInit>> = []
  sentAnswers: string[] = []

  constructor(config?: RTCConfiguration) {
    super()
    FakePeerConnection.lastConfig = config
  }

  createDataChannel(label: string): RTCDataChannel {
    const channel = new FakeDataChannel()
    channel.label = label
    this.createdChannels.push(channel)
    return channel as unknown as RTCDataChannel
  }

  async createOffer(options?: RTCOfferOptions): Promise<RTCSessionDescriptionInit> {
    if (options?.iceRestart) return { type: 'offer', sdp: '' }
    return { type: 'offer', sdp: 'v=0-offer' }
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    this.sentAnswers.push('v=0-answer')
    return { type: 'answer', sdp: 'v=0-answer' }
  }

  async setLocalDescription(description?: Partial<RTCSessionDescriptionInit>) {
    if (description?.type === 'rollback') {
      this.rollbacks += 1
      // Rollback returns the signaling state to stable.
      this.signalingState = 'stable'
      this.localDescription = null
      return
    }
    // An offer without explicit SDP is the ICE-restart shape.
    if (description?.type === 'offer' && !description.sdp) {
      this.restarts += 1
      this.signalingState = 'have-local-offer'
    }
    if (description?.sdp) {
      this.localDescription = {
        type: description.type!,
        sdp: description.sdp,
      } as unknown as RTCSessionDescription
      if (description.type === 'offer') this.signalingState = 'have-local-offer'
      if (description.type === 'answer') this.signalingState = 'stable'
    }
  }

  async setRemoteDescription(description: Partial<RTCSessionDescriptionInit>) {
    this.setRemoteCalls.push(description)
    this.remoteDescription = description as RTCSessionDescription
    if (description.type === 'offer') this.signalingState = 'have-remote-offer'
  }

  async addIceCandidate() {}

  close() {
    this.connectionState = 'closed'
  }
}

const PEER = 'peer_ABCDEFGHJKLMNPQR'

describe('M2 connection policy in PeerLinkManager', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakePeerConnection.lastConfig = undefined
    vi.stubGlobal('RTCPeerConnection', FakePeerConnection)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('builds peer connections with the milestone STUN configuration', () => {
    const manager = new PeerLinkManager(makeCallbacks() as unknown as Callbacks)
    const link = manager.ensure(PEER, false)

    expect(link).not.toBeNull()
    expect(FakePeerConnection.lastConfig?.iceServers).toEqual([...STUN_SERVERS])
    expect(JSON.stringify(FakePeerConnection.lastConfig)).not.toContain('turn')
    manager.close()
  })

  it('restarts ICE once when the handshake stalls past the timeout', async () => {
    const callbacks = makeCallbacks()
    const manager = new PeerLinkManager(callbacks as unknown as Callbacks)
    const link = manager.ensure(PEER, true)
    expect(link).not.toBeNull()

    await Promise.resolve()

    const pc = link!.pc as unknown as FakePeerConnection
    expect(pc.restarts).toBe(0)

    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS - 1)
    expect(pc.restarts).toBe(0)

    // Timeout fires, then the first restart runs after its 2s backoff.
    await vi.advanceTimersByTimeAsync(1 + 2_000)
    expect(pc.restarts).toBe(1)
    manager.close()
  })

  it('stops restarting after the bounded limit and fails the link', async () => {
    const callbacks = makeCallbacks()
    const manager = new PeerLinkManager(callbacks as unknown as Callbacks)
    const link = manager.ensure(PEER, true)

    for (let i = 0; i < ICE_RESTART_LIMIT; i++) {
      // Timeout, then restart N after its backoff (2s, 4s).
      await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS + 2_000 * 2 ** i)
    }
    const pc = link!.pc as unknown as FakePeerConnection
    expect(pc.restarts).toBe(ICE_RESTART_LIMIT)

    // The next timeout must give up instead of restarting forever.
    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS)
    expect(pc.restarts).toBe(ICE_RESTART_LIMIT)
    expect(callbacks.log).toHaveBeenCalledWith(
      'error',
      expect.stringContaining('connection attempts exhausted'),
    )
    manager.close()
  })

  it('cancels the timeout policy once the datachannel opens', async () => {
    const callbacks = makeCallbacks()
    const manager = new PeerLinkManager(callbacks as unknown as Callbacks)
    const link = manager.ensure(PEER, true)
    const pc = link!.pc as unknown as FakePeerConnection

    await Promise.resolve()
    const channel = pc.createdChannels[0]
    channel.readyState = 'open'
    channel.dispatchEvent(new Event('open'))

    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS * 3)
    expect(pc.restarts).toBe(0)
    expect(callbacks.log).not.toHaveBeenCalledWith(
      'error',
      expect.stringContaining('connection attempts exhausted'),
    )
    manager.close()
  })

  it('resolves SDP glare by rolling back the pending local offer', async () => {
    const callbacks = makeCallbacks()
    const manager = new PeerLinkManager(callbacks as unknown as Callbacks)
    // Initiator: sends its own offer and enters have-local-offer.
    const link = manager.ensure(PEER, true)
    await vi.advanceTimersByTimeAsync(0)

    const pc = link!.pc as unknown as FakePeerConnection
    expect(pc.signalingState).toBe('have-local-offer')
    expect(pc.rollbacks).toBe(0)

    // The remote peer's own ICE-restart offer arrives: glare.
    manager.acceptOffer(PEER, 'v=0-remote-offer')
    // acceptOffer enqueues; let the serialized operation run.
    await vi.advanceTimersByTimeAsync(0)

    // Rollback resolved our pending offer, then the remote offer was applied.
    expect(pc.rollbacks).toBe(1)
    expect(pc.signalingState).toBe('stable')
    expect(pc.remoteDescription?.sdp).toBe('v=0-remote-offer')

    // And an answer went back so the pair converges with one surviving offer.
    expect(pc.sentAnswers.length).toBe(1)
    const answers = callbacks.send.mock.calls.filter(
      ([message]) => (message as SignalMessage).type === 'answer',
    )
    expect(answers).toHaveLength(1)
    const answerMessage = answers[0][0] as Extract<SignalMessage, { type: 'answer' }>
    expect(answerMessage.sdp).toBe('v=0-answer')
    manager.close()
  })

  it('does not roll back when accepting an offer in stable state', async () => {
    const callbacks = makeCallbacks()
    const manager = new PeerLinkManager(callbacks as unknown as Callbacks)
    // Non-initiator: no local offer, signaling stays stable.
    const link = manager.ensure(PEER, false)

    const pc = link!.pc as unknown as FakePeerConnection
    expect(pc.signalingState).toBe('stable')

    manager.acceptOffer(PEER, 'v=0-remote-offer')
    await vi.advanceTimersByTimeAsync(0)

    expect(pc.rollbacks).toBe(0)
    expect(pc.setRemoteCalls.map((call) => call.type)).toEqual(['offer'])
    expect(pc.sentAnswers.length).toBe(1)
    manager.close()
  })
})
