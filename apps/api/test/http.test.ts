import { exports } from "cloudflare:workers";
import { env, runInDurableObject } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import app from "../src/index";
import type { Bindings } from "../src/types/bindings";

type Json = Record<string, unknown>;

async function json(res: Response): Promise<Json> {
  return (await res.json()) as Json;
}

/**
 * HTTP surface tests for M0: health, room creation, room status and
 * input validation. These run inside the Workers runtime via the
 * vitest-pool-workers integration.
 */

const worker = exports.default;
const API_BASE = "https://example.com/api/v1";

async function createRoom(): Promise<{ roomId: string; joinUrl: string }> {
  const res = await worker.fetch(`${API_BASE}/rooms`, { method: "POST" });
  expect(res.status).toBe(201);
  return (await res.json()) as { roomId: string; joinUrl: string };
}

describe("GET /api/v1/health", () => {
  it("returns ok", async () => {
    const res = await worker.fetch(`${API_BASE}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("POST /api/v1/rooms", () => {
  it("creates a room with a shareable random ID and join URL", async () => {
    const room = await createRoom();
    expect(room.roomId).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(room.joinUrl).toBe(`https://example.com/join/${room.roomId}`);
  });

  it("generates distinct IDs across calls", async () => {
    const a = await createRoom();
    const b = await createRoom();
    expect(a.roomId).not.toBe(b.roomId);
  });

  it("fails closed when the creation rate limiter rejects the actor", async () => {
    const bindings: Bindings = {
      ROOM: env.ROOM,
      ROOM_CREATION_RATE_LIMITER: {
        limit: async () => ({ success: false }),
      },
    };

    const res = await app.request(`${API_BASE}/rooms`, { method: "POST" }, bindings);
    expect(res.status).toBe(429);
    expect(((await json(res)).error as Json).code).toBe("RATE_LIMITED");
  });
});

describe("room passwords", () => {
  it("creates an open room without a token and admits a tokenless socket", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms`, { method: "POST" });
    const body = (await res.json()) as {
      roomId: string;
      hasPassword: boolean;
      joinToken?: string;
    };
    expect(body.hasPassword).toBe(false);
    expect(body.joinToken).toBeUndefined();

    // Tokenless upgrade succeeds on an open room.
    const ws = await worker.fetch(`${API_BASE}/rooms/${body.roomId}/socket`, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
    });
    expect(ws.status).toBe(101);
    ws.webSocket?.accept();
    ws.webSocket?.close(1000, "test complete");
  });

  it("creates a password-protected room and returns the creator token", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "s3cret-pass" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      roomId: string;
      hasPassword: boolean;
      joinToken: string;
    };
    expect(body.hasPassword).toBe(true);
    expect(body.joinToken).toMatch(/^[A-HJ-NP-Z2-9]{32}$/);

    // Public status must not leak whether the room is protected.
    const status = await worker.fetch(`${API_BASE}/rooms/${body.roomId}`);
    expect(Object.keys(await status.json())).toEqual(["roomId", "status", "peerCount"]);
  });

  it("rejects a websocket without a valid token on a protected room", async () => {
    const created = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "s3cret-pass" }),
    });
    const { roomId, joinToken } = (await created.json()) as {
      roomId: string;
      joinToken: string;
    };
    const socketUrl = `${API_BASE}/rooms/${roomId}/socket`;

    // No token at all.
    const noToken = await worker.fetch(socketUrl, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
    });
    expect(noToken.status).toBe(403);
    expect(((await json(noToken)) as { error?: Json }).error?.code).toBe("INVALID_PEER");

    // Wrong token.
    const badToken = await worker.fetch(`${socketUrl}?token=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
    });
    expect(badToken.status).toBe(403);

    // The creator's own token works.
    const good = await worker.fetch(`${socketUrl}?token=${joinToken}`, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
    });
    expect(good.status).toBe(101);
    good.webSocket?.accept();
    good.webSocket?.close(1000, "test complete");
  });

  it("exchanges a correct password for a join token", async () => {
    const created = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "s3cret-pass" }),
    });
    const { roomId } = (await created.json()) as { roomId: string };

    const joined = await worker.fetch(`${API_BASE}/rooms/${roomId}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "s3cret-pass" }),
    });
    expect(joined.status).toBe(200);
    const body = (await joined.json()) as {
      roomId: string;
      hasPassword: boolean;
      joinToken: string;
    };
    expect(body.roomId).toBe(roomId);
    expect(body.hasPassword).toBe(true);
    expect(body.joinToken).toMatch(/^[A-HJ-NP-Z2-9]{32}$/);

    // The exchanged token opens the socket.
    const ws = await worker.fetch(`${API_BASE}/rooms/${roomId}/socket?token=${body.joinToken}`, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
    });
    expect(ws.status).toBe(101);
    ws.webSocket?.accept();
    ws.webSocket?.close(1000, "test complete");
  });

  it("rejects a wrong or missing password with 403 and never 404-vs-403 confusion for live rooms", async () => {
    const created = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "s3cret-pass" }),
    });
    const { roomId } = (await created.json()) as { roomId: string };

    const wrong = await worker.fetch(`${API_BASE}/rooms/${roomId}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "wrong-password" }),
    });
    expect(wrong.status).toBe(403);
    expect(((await json(wrong)) as { error?: Json }).error?.code).toBe("INVALID_MESSAGE");

    const missing = await worker.fetch(`${API_BASE}/rooms/${roomId}/join`, {
      method: "POST",
    });
    expect(missing.status).toBe(403);

    // A well-formed but nonexistent room still reports ROOM_NOT_FOUND.
    const ghost = await worker.fetch(`${API_BASE}/rooms/ZZZZZZZZ/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "whatever" }),
    });
    expect(ghost.status).toBe(404);
    expect(((await json(ghost)) as { error?: Json }).error?.code).toBe("ROOM_NOT_FOUND");
  });

  it("rejects malformed password payloads", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "ab" }),
    });
    expect(res.status).toBe(400);
  });

  it("does not require a password when joining an open room", async () => {
    const { roomId } = await createRoom();
    const joined = await worker.fetch(`${API_BASE}/rooms/${roomId}/join`, {
      method: "POST",
    });
    expect(joined.status).toBe(200);
    const body = (await joined.json()) as { hasPassword: boolean; joinToken: string };
    expect(body.hasPassword).toBe(false);
    expect(body.joinToken).toMatch(/^[A-HJ-NP-Z2-9]{32}$/);
  });
});

describe("GET /api/v1/rooms/:roomId", () => {
  let roomId: string;
  beforeEach(async () => {
    ({ roomId } = await createRoom());
  });

  it("reports an empty active room without leaking internal state", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/${roomId}`);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toEqual({
      roomId,
      status: "active",
      peerCount: 0,
    });
    // No SDP/ICE/internal fields.
    expect(Object.keys(body)).toEqual(["roomId", "status", "peerCount"]);
  });

  it("accepts lowercase room IDs (case-insensitive)", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/${roomId.toLowerCase()}`);
    expect(res.status).toBe(200);
    expect((await json(res)).roomId).toBe(roomId);
  });

  it("rejects malformed room IDs with a typed error", async () => {
    for (const bad of [
      "short",
      "WAYTOOLONGID",
      "has-0-and-o",
      "not-a-room!",
      "IIIIIIII",
      "OOOOOOOO",
    ]) {
      const res = await worker.fetch(`${API_BASE}/rooms/${bad}`);
      expect(res.status).toBe(400);
      const body = (await json(res)).error as Json;
      expect(body.code).toBe("INVALID_MESSAGE");
    }
  });

  it("returns ROOM_NOT_FOUND for a well-formed ID that was never created", async () => {
    const res = await worker.fetch(`${API_BASE}/rooms/ZZZZZZZZ`);
    expect(res.status).toBe(404);
    expect(((await json(res)).error as Json).code).toBe("ROOM_NOT_FOUND");
  });
});

describe("HTTP and WebSocket boundaries", () => {
  it("rejects plaintext requests outside loopback development", async () => {
    const res = await worker.fetch("http://example.com/api/v1/health");
    expect(res.status).toBe(400);
    expect(((await json(res)).error as Json).code).toBe("INVALID_MESSAGE");
  });

  it("adds CORS headers only for an origin listed in ALLOWED_ORIGINS", async () => {
    const allowed = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { Origin: "http://localhost:3000" },
    });
    expect(allowed.status).toBe(201);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");

    const denied = await worker.fetch(`${API_BASE}/rooms`, {
      method: "POST",
      headers: { Origin: "https://malicious.example" },
    });
    expect(denied.status).toBe(403);
  });

  it("honors a custom ALLOWED_ORIGINS value supplied through bindings", async () => {
    const bindings: Bindings = {
      ROOM: env.ROOM,
      ROOM_CREATION_RATE_LIMITER: { limit: async () => ({ success: true }) },
      ALLOWED_ORIGINS: "https://staging.jupiter.example",
    };

    const allowed = await app.request(
      `${API_BASE}/rooms`,
      { method: "POST", headers: { Origin: "https://staging.jupiter.example" } },
      bindings,
    );
    expect(allowed.status).toBe(201);

    const stillDenied = await app.request(
      `${API_BASE}/rooms`,
      { method: "POST", headers: { Origin: "http://localhost:3000" } },
      bindings,
    );
    expect(stillDenied.status).toBe(403);
  });

  it("requires an actual WebSocket upgrade and rejects a disallowed Origin", async () => {
    const { roomId } = await createRoom();
    const socketUrl = `${API_BASE}/rooms/${roomId}/socket`;

    const notUpgrade = await worker.fetch(socketUrl);
    expect(notUpgrade.status).toBe(426);

    const crossSite = await worker.fetch(socketUrl, {
      headers: {
        Upgrade: "websocket",
        Origin: "https://malicious.example",
      },
    });
    expect(crossSite.status).toBe(403);

    const allowed = await worker.fetch(socketUrl, {
      headers: {
        Upgrade: "websocket",
        Origin: "http://localhost:3000",
      },
    });
    expect(allowed.status).toBe(101);
    allowed.webSocket?.accept();
    allowed.webSocket?.close(1000, "test complete");
  });

  it("validates room IDs passed directly across the Durable Object RPC boundary", async () => {
    const stub = env.ROOM.getByName("rpc-boundary-validation");
    await expect(
      runInDurableObject(stub, async (instance) => instance.create("IIIIIIII")),
    ).rejects.toThrow(/roomId/i);
  });
});

describe("unknown routes", () => {
  it("responds with a typed 404", async () => {
    const res = await worker.fetch("https://example.com/nope");
    expect(res.status).toBe(404);
    expect(((await json(res)).error as Json).code).toBe("NOT_FOUND");
  });

  it("does not expose unversioned API routes", async () => {
    const res = await worker.fetch("https://example.com/health");
    expect(res.status).toBe(404);
    expect(((await json(res)).error as Json).code).toBe("NOT_FOUND");
  });
});
