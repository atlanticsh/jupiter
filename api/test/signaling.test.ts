import { exports } from "cloudflare:workers";
import { env, runInDurableObject } from "cloudflare:test";
import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Signaling tests for M0: peer admission, discovery, message routing,
 * validation errors, best-effort admission and clean disconnects.
 *
 * WebSocket pairs are exercised through the Worker's own socket handling
 * inside the Workers runtime (no external server needed).
 */

const worker = exports.default;
const API_BASE = "https://example.com/api/v1";

type ServerMessage = Record<string, unknown> & { type: string };

/** Minimal signaling client backed by the runtime's WebSocket implementation. */
class SignalingClient {
  private ws: WebSocket | null = null;
  readonly messages: ServerMessage[] = [];
  private waiters: Array<{
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
  }> = [];

  async connect(roomId: string): Promise<void> {
    const res = await worker.fetch(`${API_BASE}/rooms/${roomId}/socket`, {
      headers: { Upgrade: "websocket" },
    });
    if (res.status !== 101 || !res.webSocket) {
      throw new Error(`upgrade failed with ${res.status}`);
    }
    this.ws = res.webSocket;
    this.ws.addEventListener("message", (ev: MessageEvent) => {
      const msg = JSON.parse(String(ev.data)) as ServerMessage;
      this.messages.push(msg);
      for (let i = this.waiters.length - 1; i >= 0; i--) {
        if (this.waiters[i].predicate(msg)) {
          this.waiters[i].resolve(msg);
          this.waiters.splice(i, 1);
        }
      }
    });
    // Inside the Workers runtime there is no asynchronous "open" handshake:
    // once accepted, the client side of the pair is usable immediately.
    this.ws.accept();
  }

  send(obj: unknown): void {
    this.ws!.send(JSON.stringify(obj));
  }

  sendRaw(text: string): void {
    this.ws!.send(text);
  }

  waitFor(predicate: (m: ServerMessage) => boolean, timeoutMs = 2000): Promise<ServerMessage> {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting for message")), timeoutMs);
      this.waiters.push({
        predicate,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
    });
  }

  waitForClose(timeoutMs = 2000): Promise<void> {
    if (this.ws?.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting for close")), timeoutMs);
      this.ws?.addEventListener(
        "close",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }

  close(): void {
    this.ws?.close();
  }
}

async function createRoom(): Promise<string> {
  const res = await worker.fetch(`${API_BASE}/rooms`, { method: "POST" });
  expect(res.status).toBe(201);
  const { roomId } = (await res.json()) as { roomId: string };
  return roomId;
}

async function roomStatus(roomId: string): Promise<{ status: string; peerCount: number }> {
  const res = await worker.fetch(`${API_BASE}/rooms/${roomId}`);
  return (await res.json()) as { status: string; peerCount: number };
}

let roomId: string;

beforeEach(async () => {
  roomId = await createRoom();
});

describe("peer admission and discovery", () => {
  it("assigns distinct ephemeral peer IDs and announces join/leave", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);

    const connectedA = await a.waitFor((m) => m.type === "connected");
    expect(connectedA.peerId).toMatch(/^peer_/);
    expect(connectedA.peers).toEqual([]);

    const b = new SignalingClient();
    await b.connect(roomId);

    const connectedB = await b.waitFor((m) => m.type === "connected");
    expect(connectedB.peerId).toMatch(/^peer_/);
    expect(connectedB.peerId).not.toBe(connectedA.peerId);
    expect(connectedB.peers).toEqual([connectedA.peerId]);

    const joinedAtA = await a.waitFor((m) => m.type === "peer-joined");
    expect(joinedAtA.peerId).toBe(connectedB.peerId);

    // Leave is announced to the remaining peers.
    b.close();
    const left = await a.waitFor((m) => m.type === "peer-left" && m.peerId === connectedB.peerId);
    expect(left.peerId).toBe(connectedB.peerId);
    a.close();
  });

  it("reports live peer count in room status", async () => {
    expect((await roomStatus(roomId)).peerCount).toBe(0);

    const a = new SignalingClient();
    await a.connect(roomId);
    expect((await roomStatus(roomId)).peerCount).toBe(1);

    const b = new SignalingClient();
    await b.connect(roomId);
    expect((await roomStatus(roomId)).peerCount).toBe(2);

    a.close();
    b.close();
  });
});

describe("signaling routing", () => {
  it("routes offer, answer and ICE candidates between peers", async () => {
    const a = new SignalingClient();
    const b = new SignalingClient();
    await a.connect(roomId);
    await b.connect(roomId);

    const peerA = (await a.waitFor((m) => m.type === "connected")).peerId as string;
    const peerB = (await b.waitFor((m) => m.type === "connected")).peerId as string;
    await a.waitFor((m) => m.type === "peer-joined");

    a.send({ type: "offer", targetPeerId: peerB, sdp: "v=0 offer" });
    const offer = await b.waitFor((m) => m.type === "offer");
    expect(offer.fromPeerId).toBe(peerA);
    expect(offer.sdp).toBe("v=0 offer");

    b.send({ type: "answer", targetPeerId: peerA, sdp: "v=0 answer" });
    const answer = await a.waitFor((m) => m.type === "answer");
    expect(answer.fromPeerId).toBe(peerB);
    expect(answer.sdp).toBe("v=0 answer");

    b.send({
      type: "ice-candidate",
      targetPeerId: peerA,
      candidate: {
        candidate: "candidate:1 1 udp 1 10.0.0.1 50000 typ host",
        sdpMid: "0",
        sdpMLineIndex: 0,
      },
    });
    const ice = await a.waitFor((m) => m.type === "ice-candidate");
    expect(ice.fromPeerId).toBe(peerB);
    expect((ice.candidate as { candidate: string }).candidate).toContain("typ host");

    a.close();
    b.close();
  });

  it("rejects signaling targeted at nonexistent peers with PEER_NOT_FOUND", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    await a.waitFor((m) => m.type === "connected");

    a.send({ type: "offer", targetPeerId: "peer_BBBBBBBBBBBBBBBB", sdp: "x" });
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("PEER_NOT_FOUND");
    a.close();
  });
});

describe("signaling validation", () => {
  it("rejects unknown message types with INVALID_MESSAGE", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    a.send({ type: "bogus-type" });
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    a.close();
  });

  it("rejects malformed JSON with INVALID_MESSAGE", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    a.sendRaw("{not json");
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    a.close();
  });

  it("rejects oversized SDP payloads", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    const peerB = "peer_BBBBBBBBBBBBBBBB";
    a.send({ type: "offer", targetPeerId: peerB, sdp: "x".repeat(65 * 1024) });
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    a.close();
  });

  it("closes the socket after a frame exceeds the total byte limit", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    a.sendRaw("x".repeat(129 * 1024));
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    await a.waitForClose();
  });

  it("measures SDP limits in UTF-8 bytes rather than UTF-16 code units", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    a.send({
      type: "offer",
      targetPeerId: "peer_BBBBBBBBBBBBBBBB",
      sdp: "\u0800".repeat(64 * 1024),
    });
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    a.close();
  });

  it("rejects malformed target peer IDs before routing", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);
    a.send({ type: "offer", targetPeerId: "not-a-peer", sdp: "x" });
    const err = await a.waitFor((m) => m.type === "error");
    expect(err.code).toBe("INVALID_MESSAGE");
    a.close();
  });

  it("rate-limits signaling bursts and closes the abusive socket", async () => {
    const a = new SignalingClient();
    const b = new SignalingClient();
    await a.connect(roomId);
    await b.connect(roomId);
    const peerB = (await b.waitFor((m) => m.type === "connected")).peerId as string;

    for (let i = 0; i < 121; i++) {
      a.send({
        type: "ice-candidate",
        targetPeerId: peerB,
        candidate: { candidate: `candidate:${i} 1 udp 1 192.0.2.1 50000 typ host` },
      });
    }

    const limited = await a.waitFor((m) => m.type === "error" && m.code === "RATE_LIMITED");
    expect(limited.code).toBe("RATE_LIMITED");
    await a.waitForClose();
    b.close();
  });

  it("closes a socket after repeated malformed frames", async () => {
    const a = new SignalingClient();
    await a.connect(roomId);

    a.sendRaw("{bad-one");
    a.sendRaw("{bad-two");
    a.sendRaw("{bad-three");

    await a.waitForClose();
    expect(a.messages.filter((message) => message.type === "error")).toHaveLength(3);
  });

  it("keeps the connection usable after an invalid message", async () => {
    const a = new SignalingClient();
    const b = new SignalingClient();
    await a.connect(roomId);
    await b.connect(roomId);
    const peerA = (await a.waitFor((m) => m.type === "connected")).peerId as string;
    const peerB = (await b.waitFor((m) => m.type === "connected")).peerId as string;
    await a.waitFor((m) => m.type === "peer-joined");

    a.send({ type: "bogus" });
    await a.waitFor((m) => m.type === "error");

    a.send({ type: "offer", targetPeerId: peerB, sdp: "still-alive" });
    const offer = await b.waitFor((m) => m.type === "offer");
    expect(offer.sdp).toBe("still-alive");
    expect(offer.fromPeerId).toBe(peerA);

    a.close();
    b.close();
  });
});

describe("best-effort room admission", () => {
  it("admits a sixth peer without a product-level participant cap", async () => {
    const clients: SignalingClient[] = [];
    for (let i = 0; i < 6; i++) {
      const c = new SignalingClient();
      await c.connect(roomId);
      await c.waitFor((m) => m.type === "connected");
      clients.push(c);
    }
    expect(await roomStatus(roomId)).toMatchObject({ peerCount: 6 });
    expect(await roomStatus(roomId)).not.toHaveProperty("maxPeers");
    clients.forEach((c) => c.close());
  });

  it("frees capacity after peers disconnect", async () => {
    const first = new SignalingClient();
    await first.connect(roomId);
    expect((await roomStatus(roomId)).peerCount).toBe(1);
    first.close();

    // Allow the close event to be delivered to the DO before asserting.
    await vi.waitFor(async () => {
      expect((await roomStatus(roomId)).peerCount).toBe(0);
    });

    const next = new SignalingClient();
    await next.connect(roomId);
    expect((await roomStatus(roomId)).peerCount).toBe(1);
    next.close();
  });
});

describe("room lifecycle", () => {
  it("removes an idle room when its scheduled alarm fires", async () => {
    const stub = env.ROOM.getByName(roomId);
    await runInDurableObject(stub, async (instance) => {
      await instance.alarm();
    });

    const response = await worker.fetch(`${API_BASE}/rooms/${roomId}`);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "ROOM_NOT_FOUND" },
    });
  });
});
