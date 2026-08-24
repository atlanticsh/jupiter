import { DurableObject } from "cloudflare:workers";
import {
  MAX_SIGNALING_MESSAGE_BYTES,
  signalMessageSchema,
  type ServerMessage,
} from "../schemas/signaling";
import { generatePeerId } from "../lib/ids";
import { invalidMessage, peerNotFound, roomFull } from "../lib/errors";
import { ErrorCode } from "../lib/errors";
import { MAX_PEERS, ROOM_IDLE_EXPIRY_MS, type Room } from "../domain/room";
import type { Peer } from "../domain/peer";

/**
 * RoomDurableObject owns all state for one room:
 * room metadata, peer membership, WebSocket sessions and signaling routing.
 *
 * It never touches media. It validates every inbound message and routes
 * signaling payloads between peers.
 *
 * Uses the WebSocket Hibernation API so idle rooms cost nothing while
 * connections stay open.
 */
export class RoomDurableObject extends DurableObject<Record<string, never>> {
  private room: Room | null = null;

  /** Load persisted room metadata, if it exists. */
  private async ensureLoaded(): Promise<void> {
    if (this.room) return;

    // roomId is not derivable from the DO itself; it is persisted on creation.
    const stored = await this.ctx.storage.get<{
      roomId: string;
      createdAt: number;
      lastActivityAt: number;
    }>("room");

    if (!stored) {
      this.room = null;
      return;
    }

    this.room = {
      ...stored,
      peers: new Map(),
    };
  }

  /**
   * Create room state. Called by the HTTP route right after generating a
   * fresh roomId, before any client connects.
   */
  async create(roomId: string): Promise<void> {
    const now = Date.now();
    this.room = { roomId, createdAt: now, lastActivityAt: now, peers: new Map() };
    await this.ctx.storage.put("room", {
      roomId,
      createdAt: now,
      lastActivityAt: now,
    });
    await this.scheduleExpiry(now);
  }

  /** Public snapshot used by GET /rooms/:roomId. No internal state exposed. */
  async status(): Promise<{
    roomId: string;
    status: "active" | "expired";
    peerCount: number;
    maxPeers: number;
  } | null> {
    await this.ensureLoaded();
    if (this.room === null) return null;

    const peerCount = this.livePeerIds().length;
    if (peerCount === 0 && this.isIdleExpired()) {
      return { roomId: this.room.roomId, status: "expired", peerCount: 0, maxPeers: MAX_PEERS };
    }
    return { roomId: this.room.roomId, status: "active", peerCount, maxPeers: MAX_PEERS };
  }

  /**
   * Upgrade an incoming request to a signaling WebSocket and admit the peer.
   *
   * Called via the DO's fetch() handler: a Response carrying a WebSocket
   * cannot cross an RPC boundary, so the Worker forwards the raw upgrade
   * request here.
   */
  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname.endsWith("/connect")) {
      return this.connectWebSocket();
    }
    return Response.json(
      { error: { code: ErrorCode.INVALID_MESSAGE, message: "Unknown DO route." } },
      { status: 404 },
    );
  }

  async connectWebSocket(): Promise<Response> {
    await this.ensureLoaded();

    if (this.room === null) {
      return Response.json(
        { error: { code: ErrorCode.ROOM_NOT_FOUND, message: "Room does not exist." } },
        { status: 404 },
      );
    }

    if (this.isIdleExpired() && this.ctx.getWebSockets().length === 0) {
      await this.closeRoom();
      // Expiry means the room no longer accepts peers until recreated via POST /rooms.
      return Response.json(
        { error: { code: ErrorCode.ROOM_NOT_FOUND, message: "Room has expired." } },
        { status: 404 },
      );
    }

    const livePeerIds = this.livePeerIds();
    if (livePeerIds.length >= MAX_PEERS) {
      return Response.json(
        {
          error: {
            code: ErrorCode.ROOM_FULL,
            message: `The room already has the maximum number of peers (${MAX_PEERS}).`,
          },
        },
        { status: 409 },
      );
    }

    const pair = new WebSocketPair();
    const server = pair[1];

    this.ctx.acceptWebSocket(server);

    const peerId = generatePeerId();
    const now = Date.now();
    const peer: Peer = { peerId, joinedAt: now, lastActivityAt: now };

    this.serializeAttachment(server, peerId);
    this.room.peers.set(peerId, peer);
    this.room.lastActivityAt = now;
    await this.ctx.storage.put("room", {
      roomId: this.room.roomId,
      createdAt: this.room.createdAt,
      lastActivityAt: this.room.lastActivityAt,
    });

    // Cancel any pending expiry alarm — the room just became active again.
    await this.ctx.storage.deleteAlarm();

    this.sendTo(server, { type: "connected", peerId, peers: livePeerIds });
    this.broadcastExcept(peerId, { type: "peer-joined", peerId });

    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.ensureLoaded();

    const peerId = this.deserializeAttachment(ws);
    if (peerId === null) {
      this.sendError(ws, ErrorCode.INVALID_PEER, "Connection is not registered as a peer.");
      ws.close(1008, "Unregistered peer");
      return;
    }

    if (typeof message !== "string") {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Signaling messages must be JSON text.");
      return;
    }

    if (message.length > MAX_SIGNALING_MESSAGE_BYTES) {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Message exceeds size limit.");
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Malformed JSON.");
      return;
    }

    const result = signalMessageSchema.safeParse(parsed);
    if (!result.success) {
      this.sendError(ws, ErrorCode.INVALID_MESSAGE, "Invalid signaling message schema.");
      return;
    }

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

        case "peer-ready":
          // Optional readiness announcement. Reserved for future negotiation;
          // currently updates activity only.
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

  /**
   * Expiry alarm: fires after the grace period following room creation or
   * last activity with no peers. Clears durable state; the room identity dies.
   */
  override async alarm(): Promise<void> {
    await this.ensureLoaded();
    if (this.livePeerIds().length > 0) {
      // Peers are present; activity should have cancelled this alarm. Reschedule defensively.
      await this.scheduleExpiry(Date.now());
      return;
    }
    await this.closeRoom();
  }

  // -----------------------------------------------------------------------
  // Internals
  // -----------------------------------------------------------------------

  private livePeerIds(): string[] {
    const ids: string[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const id = this.deserializeAttachment(ws);
      if (id !== null) ids.push(id);
    }
    return ids;
  }

  private touchPeer(peerId: string): void {
    if (this.room === null) return;
    const peer = this.room.peers.get(peerId);
    if (peer) {
      peer.lastActivityAt = Date.now();
    }
    this.room.lastActivityAt = Date.now();
  }

  private async removePeer(ws: WebSocket): Promise<void> {
    await this.ensureLoaded();
    if (this.room === null) return;
    const peerId = this.deserializeAttachment(ws);
    if (peerId === null) return;

    this.room.peers.delete(peerId);
    this.room.lastActivityAt = Date.now();
    await this.ctx.storage.put("room", {
      roomId: this.room.roomId,
      createdAt: this.room.createdAt,
      lastActivityAt: this.room.lastActivityAt,
    });
    this.broadcast({ type: "peer-left", peerId });

    if (this.livePeerIds().length === 0) {
      await this.scheduleExpiry(Date.now());
    }
  }

  private async scheduleExpiry(from: number): Promise<void> {
    await this.ctx.storage.setAlarm(from + ROOM_IDLE_EXPIRY_MS);
  }

  private isIdleExpired(): boolean {
    if (this.room === null) return true;
    return Date.now() - this.room.lastActivityAt > ROOM_IDLE_EXPIRY_MS;
  }

  private async closeRoom(): Promise<void> {
    this.broadcast({ type: "room-closed" });
    for (const ws of this.ctx.getWebSockets()) {
      ws.close(1001, "room closed");
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
  }

  private findSocket(peerId: string): WebSocket | null {
    for (const ws of this.ctx.getWebSockets()) {
      if (this.deserializeAttachment(ws) === peerId) return ws;
    }
    return null;
  }

  private routeTo(targetPeerId: string, msg: ServerMessage): void {
    const target = this.findSocket(targetPeerId);
    if (target === null) {
      throw new Error(`${ErrorCode.PEER_NOT_FOUND}: ${targetPeerId}`);
    }
    this.sendTo(target, msg);
  }

  private sendTo(ws: WebSocket, msg: ServerMessage): void {
    ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      ws.send(payload);
    }
  }

  private broadcastExcept(exceptPeerId: string, msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (this.deserializeAttachment(ws) !== exceptPeerId) {
        ws.send(payload);
      }
    }
  }

  private sendError(ws: WebSocket, code: string, message: string): void {
    this.sendTo(ws, { type: "error", code, message });
  }

  /**
   * The Hibernation API supports per-socket attachments, but they must be
   * serialized tags. We store the peerId as a plain string tag via
   * serializeAttachment and read it back safely.
   */
  private serializeAttachment(ws: WebSocket, peerId: string): void {
    (ws as WebSocket & { __peerId?: string }).serializeAttachment(peerId);
  }

  private deserializeAttachment(ws: WebSocket): string | null {
    try {
      const value = ws.deserializeAttachment() as unknown;
      return typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  }
}
