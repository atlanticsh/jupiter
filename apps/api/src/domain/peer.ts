/**
 * Peer domain model.
 *
 * A peer is a network participant, not a platform type. The server never
 * knows or cares whether a peer runs on desktop, laptop or Android.
 */

export type Peer = {
  peerId: string;
  joinedAt: number;
  lastActivityAt: number;
};

/**
 * Password-derived room gate. Only the hash and its salt are persisted;
 * the plaintext password exists solely inside one request.
 */
export type RoomPasswordRecord = {
  salt: string;
  hash: string;
};
