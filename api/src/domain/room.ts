import type { Peer } from "./peer";

/**
 * Room domain model. Ephemeral state, owned by the room's Durable Object.
 */

export const MAX_PEERS = 5;

/** Grace period (ms) after the last peer leaves before the room expires. */
export const ROOM_IDLE_EXPIRY_MS = 5 * 60 * 1000;

export type RoomStatusValue = "active" | "expired";

export type RoomSnapshot = {
  roomId: string;
  status: RoomStatusValue;
  peerCount: number;
  maxPeers: number;
};

export type Room = {
  roomId: string;
  createdAt: number;
  lastActivityAt: number;
  peers: Map<string, Peer>;
};
