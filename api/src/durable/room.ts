import { DurableObject } from "cloudflare:workers";
import type { Bindings } from "../types/bindings";
import {
  MAX_DISCOVERY_PEERS,
  MAX_SIGNALING_MESSAGE_BYTES,
  serverMessageSchema,
  signalMessageSchema,
  utf8ByteLength,
  type ServerMessage,
} from "../schemas/signaling";
import { roomIdParamSchema, joinTokenSchema } from "../schemas/room";
import { generatePeerId, generateJoinToken } from "../lib/ids";
import { ErrorCode } from "../lib/errors";
import { hashRoomPassword, verifyRoomPassword } from "../lib/password";
import { ROOM_IDLE_EXPIRY_MS, type Room, type StoredRoom } from "../domain/room";
import type { Peer, RoomPasswordRecord } from "../domain/peer";

const SIGNAL_RATE_WINDOW_MS = 10_000;
export const SIGNAL_MESSAGES_PER_PEER_PER_WINDOW = 120;
const SIGNAL_MESSAGES_PER_ROOM_PER_WINDOW = 600;
const CONNECTIONS_PER_ROOM_PER_WINDOW = 120;
const MAX_PROTOCOL_VIOLATIONS = 3;

interface SocketAttachment {
  peerId: string;
  rateWindowStartedAt: number;
  messagesInWindow: number;
  protocolViolations: number;
}

interface RateWindow {
  startedAt: number;
  count: number;
}

/**
 * One hibernatable Durable Object owns one room's membership and signaling.
 * It handles control metadata only; RTP and DataChannel payloads never enter it.
 */
export class RoomDurableObject extends DurableObject<Bindings> {
  private room: Room | null = null;
  private storedPassword: RoomPasswordRecord | null = null;
  /** Issued capability tokens; small and bounded by the room lifetime. */
  private readonly joinTokens = new Set<string>();
  private roomMessageRate: RateWindow = { startedAt: 0, count: 0 };
  private roomConnectionRate: RateWindow = { startedAt: 0, count: 0 };
  private readonly socketsByPeerId = new Map<string, WebSocket>();

  private async ensureLoaded(): Promise<void> {
    if (this.room) return;

    const stored = await this.ctx.storage.get<StoredRoom>("room");

    this.room = stored
      ? {
          roomId: stored.roomId,
          createdAt: stored.createdAt,
          lastActivityAt: stored.lastActivityAt,
          peers: new Map(),
        }
      : null;
    this.storedPassword = stored?.password ?? null;
  }

  /**
   * Validate the RPC command even though the Worker currently supplies it.
   * `password` is optional; when present, only its hash is persisted.
   */
  async create(roomId: unknown, password?: string): Promise<string> {
    const validRoomId = roomIdParamSchema.parse(roomId);
    const record = password === undefined ? null : await hashRoomPassword(password);
    const now = Date.now();
    this.room = {
      roomId: validRoomId,
      createdAt: now,
      lastActivityAt: now,
      peers: new Map(),
    };
    this.storedPassword = record;
    await this.ctx.storage.put("room", {
      roomId: validRoomId,
      createdAt: now,
      lastActivityAt: now,
      password: record,
    } satisfies StoredRoom);
    await this.scheduleExpiry(now);

    // Open rooms need no capability token; only gated rooms issue one here.
    if (record === null) {
      this.joinTokens.clear();
      return "";
    }

    // The creator knows the password: issue a token.
    const joinToken = generateJoinToken();
    this.joinTokens.add(joinToken);
    return joinToken;
  }

  /**
   * Exchange a room password for a WebSocket capability token.
   * Throws ROOM_NOT_FOUND / INVALID_MESSAGE on failure.
   */
  async join(
    roomId: unknown,
    password?: string,
  ): Promise<{
    roomId: string;
    hasPassword: boolean;
    joinToken: string;
  }> {
    await this.ensureLoaded();
    const validRoomId = roomIdParamSchema.parse(roomId);
    if (this.room === null) {
      throw new Error(`${ErrorCode.ROOM_NOT_FOUND}: room does not exist`);
    }
    if (this.isIdleExpired() && this.ctx.getWebSockets().length === 0) {
      await this.closeRoom();
      throw new Error(`${ErrorCode.ROOM_NOT_FOUND}: room has expired`);
    }

    const hasPassword = this.storedPassword !== null;
    if (hasPassword && this.storedPassword !== null) {
      if (password === undefined) {
        throw new Error(`${ErrorCode.INVALID_MESSAGE}: room requires a password`);
      }
      const ok = await verifyRoomPassword(password, this.storedPassword);
      if (!ok) {
        throw new Error(`${ErrorCode.INVALID_MESSAGE}: invalid room password`);
      }
    }

    let joinToken = generateJoinToken();
    // Validate against our own schema before handing it out.
    joinToken = joinTokenSchema.parse(joinToken);
    this.joinTokens.add(joinToken);
    return { roomId: validRoomId, hasPassword, joinToken };
  }

  /** Public status never exposes whether a room has a password. */
  async status(): Promise<{
    roomId: string;
    status: "active" | "expired";
    peerCount: number;
  } | null> {
    await this.ensureLoaded();
    if (this.room === null) return null;

    const peerCount = this.livePeerCount();
    return {
      roomId: this.room.roomId,
      status: peerCount === 0 && this.isIdleExpired() ? "expired" : "active",
      peerCount,
    };
  }

  /** A WebSocket-bearing Response must be produced inside the DO fetch handler. */
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" || !url.pathname.endsWith("/connect")) {
      return this.errorResponse(ErrorCode.INVALID_MESSAGE, "Unknown DO route.", 404);
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return this.errorResponse(ErrorCode.INVALID_MESSAGE, "WebSocket upgrade required.", 426);
    }

    const token = url.searchParams.get("token");
    if (this.storedPassword !== null) {
      // Password-protected room: the WebSocket gate demands a capability
      // token issued by create/join. Tokens are opaque and reusable for
      // the room lifetime so reconnects do not re-prompt.
      if (token === null || !this.joinTokens.has(token)) {
        return this.errorResponse(ErrorCode.INVALID_PEER, "A valid room token is required.", 403);
      }
    }

    return this.connectWebSocket();
  }

  private async connectWebSocket(): Promise<Response> {
    await this.ensureLoaded();

    if (this.room === null) {
      return this.errorResponse(ErrorCode.ROOM_NOT_FOUND, "Room does not exist.", 404);
    }

    if (this.isIdleExpired() && this.ctx.getWebSockets().length === 0) {
      await this.closeRoom();
      return this.errorResponse(ErrorCode.ROOM_NOT_FOUND, "Room has expired.", 404);
    }

    if (!this.consumeWindow(this.roomConnectionRate, CONNECTIONS_PER_ROOM_PER_WINDOW)) {
      return this.errorResponse(
        ErrorCode.RATE_LIMITED,
        "Room connection rate limit exceeded.",
        429,
      );
    }

    const livePeerIds = this.livePeerIds(MAX_DISCOVERY_PEERS);
    const pair = new WebSocketPair();
    const server = pair[1];
    const peerId = generatePeerId();
    const now = Date.now();

    this.ctx.acceptWebSocket(server);
    this.writeAttachment(server, {
      peerId,
      rateWindowStartedAt: now,
      messagesInWindow: 0,
      protocolViolations: 0,
    });
    this.socketsByPeerId.set(peerId, server);

    const peer: Peer = { peerId, joinedAt: now, lastActivityAt: now };
    this.room.peers.set(peerId, peer);
    this.room.lastActivityAt = now;
    await this.persistRoomMetadata();
    await this.ctx.storage.deleteAlarm();

    this.sendTo(server, { type: "connected", peerId, peers: livePeerIds });
    this.broadcastExcept(peerId, { type: "peer-joined", peerId });

    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.ensureLoaded();

    const attachment = this.readAttachment(ws);
    if (attachment === null) {
      this.sendError(ws, ErrorCode.INVALID_PEER, "Connection is not registered as a peer.");
      ws.close(1008, "Unregistered peer");
      return;
    }

    if (typeof message !== "string") {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Signaling messages must be JSON text.");
      ws.close(1003, "JSON text required");
      return;
    }

    if (utf8ByteLength(message) > MAX_SIGNALING_MESSAGE_BYTES) {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Message exceeds size limit.");
      ws.close(1009, "Message too large");
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      this.rejectProtocolViolation(ws, attachment, "Malformed JSON.");
      return;
    }

    const result = signalMessageSchema.safeParse(parsed);
    if (!result.success) {
      this.rejectProtocolViolation(ws, attachment, "Invalid signaling message schema.");
      return;
    }

    if (
      !this.consumePeerMessage(ws, attachment) ||
      !this.consumeWindow(this.roomMessageRate, SIGNAL_MESSAGES_PER_ROOM_PER_WINDOW)
    ) {
      this.sendError(ws, ErrorCode.RATE_LIMITED, "Signaling rate limit exceeded.");
      ws.close(1008, "Signaling rate limit exceeded");
      return;
    }

    const peerId = attachment.peerId;
    const msg = result.data;

    try {
      switch (msg.type) {
        case "offer":
        case "answer":
          this.routeTo(msg.targetPeerId, {
            type: msg.type,
            fromPeerId: peerId,
            sdp: msg.sdp,
          });
          break;
        case "ice-candidate":
          this.routeTo(msg.targetPeerId, {
            type: "ice-candidate",
            fromPeerId: peerId,
            candidate: msg.candidate,
          });
          break;
        case "leave":
          ws.close(1000, "peer left");
          break;
      }
      this.touchPeer(peerId);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith(ErrorCode.PEER_NOT_FOUND)) {
        this.sendError(ws, ErrorCode.PEER_NOT_FOUND, error.message);
        return;
      }
      throw error;
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.removePeer(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.removePeer(ws);
  }

  override async alarm(): Promise<void> {
    await this.ensureLoaded();
    if (this.livePeerCount() > 0) {
      await this.scheduleExpiry(Date.now());
      return;
    }
    await this.closeRoom();
  }

  private consumePeerMessage(ws: WebSocket, attachment: SocketAttachment): boolean {
    const now = Date.now();
    if (now - attachment.rateWindowStartedAt >= SIGNAL_RATE_WINDOW_MS) {
      attachment.rateWindowStartedAt = now;
      attachment.messagesInWindow = 0;
    }
    attachment.messagesInWindow += 1;
    this.writeAttachment(ws, attachment);
    return attachment.messagesInWindow <= SIGNAL_MESSAGES_PER_PEER_PER_WINDOW;
  }

  private rejectProtocolViolation(
    ws: WebSocket,
    attachment: SocketAttachment,
    message: string,
  ): void {
    attachment.protocolViolations += 1;
    this.writeAttachment(ws, attachment);
    this.sendError(ws, ErrorCode.INVALID_MESSAGE, message);
    if (attachment.protocolViolations >= MAX_PROTOCOL_VIOLATIONS) {
      ws.close(1008, "Repeated protocol violations");
    }
  }

  private consumeWindow(window: RateWindow, limit: number): boolean {
    const now = Date.now();
    if (now - window.startedAt >= SIGNAL_RATE_WINDOW_MS) {
      window.startedAt = now;
      window.count = 0;
    }
    window.count += 1;
    return window.count <= limit;
  }

  private livePeerIds(limit: number): string[] {
    const ids: string[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = this.readAttachment(ws);
      if (attachment !== null) {
        ids.push(attachment.peerId);
        this.socketsByPeerId.set(attachment.peerId, ws);
        if (ids.length >= limit) break;
      }
    }
    return ids;
  }

  private livePeerCount(): number {
    return this.ctx.getWebSockets().length;
  }

  private touchPeer(peerId: string): void {
    if (this.room === null) return;
    const now = Date.now();
    const peer = this.room.peers.get(peerId);
    if (peer) peer.lastActivityAt = now;
    this.room.lastActivityAt = now;
  }

  private async removePeer(ws: WebSocket): Promise<void> {
    await this.ensureLoaded();
    if (this.room === null) return;

    const attachment = this.readAttachment(ws);
    if (attachment === null) return;
    const { peerId } = attachment;

    // A socket can surface through either close or error. Clearing the
    // attachment makes membership removal and peer-left fanout idempotent.
    ws.serializeAttachment(null);
    this.socketsByPeerId.delete(peerId);
    this.room.peers.delete(peerId);
    this.room.lastActivityAt = Date.now();
    await this.persistRoomMetadata();
    this.broadcast({ type: "peer-left", peerId });

    if (this.livePeerCount() === 0) {
      await this.scheduleExpiry(Date.now());
    }
  }

  private async persistRoomMetadata(): Promise<void> {
    if (this.room === null) return;
    await this.ctx.storage.put("room", {
      roomId: this.room.roomId,
      createdAt: this.room.createdAt,
      lastActivityAt: this.room.lastActivityAt,
      password: this.storedPassword,
    } satisfies StoredRoom);
  }

  private async scheduleExpiry(from: number): Promise<void> {
    await this.ctx.storage.setAlarm(from + ROOM_IDLE_EXPIRY_MS);
  }

  private isIdleExpired(): boolean {
    return this.room === null || Date.now() - this.room.lastActivityAt > ROOM_IDLE_EXPIRY_MS;
  }

  private async closeRoom(): Promise<void> {
    this.broadcast({ type: "room-closed" });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1001, "room closed");
      } catch {
        // Socket closure is best effort during room teardown.
      }
    }
    this.room = null;
    this.socketsByPeerId.clear();
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  private findSocket(peerId: string): WebSocket | null {
    const cached = this.socketsByPeerId.get(peerId);
    if (cached) return cached;

    let scanned = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (scanned >= MAX_DISCOVERY_PEERS) break;
      scanned += 1;
      const attachment = this.readAttachment(ws);
      if (attachment !== null) {
        this.socketsByPeerId.set(attachment.peerId, ws);
        if (attachment.peerId === peerId) return ws;
      }
    }
    return null;
  }

  private routeTo(targetPeerId: string, message: ServerMessage): void {
    const target = this.findSocket(targetPeerId);
    if (target === null) {
      throw new Error(`${ErrorCode.PEER_NOT_FOUND}: ${targetPeerId}`);
    }
    try {
      this.sendTo(target, message);
    } catch {
      this.socketsByPeerId.delete(targetPeerId);
      throw new Error(`${ErrorCode.PEER_NOT_FOUND}: ${targetPeerId}`);
    }
  }

  private encode(message: ServerMessage): string {
    return JSON.stringify(serverMessageSchema.parse(message));
  }

  private sendTo(ws: WebSocket, message: ServerMessage): void {
    ws.send(this.encode(message));
  }

  private broadcast(message: ServerMessage): void {
    const payload = this.encode(message);
    let sent = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (sent >= MAX_DISCOVERY_PEERS) break;
      try {
        ws.send(payload);
        sent += 1;
      } catch {
        // A concurrent close must not abort membership cleanup for other peers.
      }
    }
  }

  private broadcastExcept(exceptPeerId: string, message: ServerMessage): void {
    const payload = this.encode(message);
    let sent = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (sent >= MAX_DISCOVERY_PEERS) break;
      if (this.readAttachment(ws)?.peerId === exceptPeerId) continue;
      try {
        ws.send(payload);
        sent += 1;
      } catch {
        // Best-effort presence fanout; direct signaling remains target-addressed.
      }
    }
  }

  private sendError(ws: WebSocket, code: string, message: string): void {
    this.sendTo(ws, { type: "error", code, message });
  }

  private errorResponse(code: string, message: string, status: number): Response {
    return Response.json({ error: { code, message } }, { status });
  }

  private writeAttachment(ws: WebSocket, attachment: SocketAttachment): void {
    ws.serializeAttachment(attachment);
  }

  private readAttachment(ws: WebSocket): SocketAttachment | null {
    try {
      const value = ws.deserializeAttachment() as unknown;
      if (typeof value === "string") {
        return {
          peerId: value,
          rateWindowStartedAt: Date.now(),
          messagesInWindow: 0,
          protocolViolations: 0,
        };
      }
      if (
        value !== null &&
        typeof value === "object" &&
        "peerId" in value &&
        typeof value.peerId === "string" &&
        "rateWindowStartedAt" in value &&
        typeof value.rateWindowStartedAt === "number" &&
        "messagesInWindow" in value &&
        typeof value.messagesInWindow === "number"
      ) {
        return {
          peerId: value.peerId,
          rateWindowStartedAt: value.rateWindowStartedAt,
          messagesInWindow: value.messagesInWindow,
          protocolViolations:
            "protocolViolations" in value && typeof value.protocolViolations === "number"
              ? value.protocolViolations
              : 0,
        };
      }
      return null;
    } catch {
      return null;
    }
  }
}
