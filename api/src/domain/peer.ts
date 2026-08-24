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
