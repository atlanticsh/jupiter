import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SignalingClient, createRoom } from './signaling'

class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static instances: FakeWebSocket[] = []

  readonly url: string
  readyState = FakeWebSocket.CONNECTING
  sent: string[] = []

  constructor(url: string) {
    super()
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  open() {
    this.readyState = FakeWebSocket.OPEN
    this.dispatchEvent(new Event('open'))
  }

  receive(value: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) }))
  }

  failBeforeOpen() {
    this.dispatchEvent(new Event('error'))
  }

  closeFromServer() {
    this.readyState = FakeWebSocket.CLOSED
    this.dispatchEvent(new Event('close'))
  }

  send(value: string) {
    this.sent.push(value)
  }

  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return
    this.readyState = FakeWebSocket.CLOSED
    this.dispatchEvent(new Event('close'))
  }
}

describe('SignalingClient boundary lifecycle', () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
    vi.stubGlobal('WebSocket', FakeWebSocket)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rejects connect when the socket errors before opening', async () => {
    const client = new SignalingClient('wss://example.test/socket', {
      onMessage: vi.fn(),
      onStatus: vi.fn(),
    })

    const connecting = client.connect()
    FakeWebSocket.instances[0].failBeforeOpen()

    await expect(connecting).rejects.toThrow(/before opening/i)
  })

  it('rejects connect when the socket closes before opening', async () => {
    const client = new SignalingClient('wss://example.test/socket', {
      onMessage: vi.fn(),
      onStatus: vi.fn(),
    })

    const connecting = client.connect()
    FakeWebSocket.instances[0].closeFromServer()

    await expect(connecting).rejects.toThrow(/before opening/i)
  })

  it('does not dispatch server messages that fail runtime validation', () => {
    const onMessage = vi.fn()
    const onProtocolError = vi.fn()
    const handlers = { onMessage, onStatus: vi.fn(), onProtocolError }
    const client = new SignalingClient('wss://example.test/socket', handlers)

    void client.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()
    socket.receive({ type: 'room-full' })

    expect(onMessage).not.toHaveBeenCalled()
    expect(onProtocolError).toHaveBeenCalledOnce()
  })

  it('validates room-creation responses before returning them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ roomId: 'IIIIIIII', joinUrl: 'not a URL' })),
    )

    await expect(createRoom('https://example.test/api/v1')).rejects.toThrow(/response/i)
  })

  it('closes idempotently after a successful connection', async () => {
    const statuses: string[] = []
    const client = new SignalingClient('wss://example.test/socket', {
      onMessage: vi.fn(),
      onStatus: (status) => statuses.push(status),
    })

    const connected = client.connect()
    FakeWebSocket.instances[0].open()
    await connected
    client.close()
    client.close()

    expect(statuses).toEqual(['connecting', 'connected', 'closed'])
  })
})
