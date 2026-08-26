/**
 * M2 connection policy: direct cross-network DataChannel.
 *
 * STUN-only by design — TURN fallback belongs to M3. Every constant here is a
 * policy point chosen for the milestone, not a quality guarantee.
 */

export interface IceServerConfig {
  urls: string
}

/** Public STUN discovery only; M3 introduces relay infrastructure. */
export const STUN_SERVERS: readonly IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

/**
 * ICE gathering can stall on symmetric networks; without a bound, a peer that
 * only gathers host candidates would wait forever before the timeout policy
 * below can even evaluate the pair.
 */
export const MAX_ICE_GATHERING_WAIT_MS = 3_000

/** A handshake that has not opened the DataChannel within this budget fails. */
export const CONNECTION_TIMEOUT_MS = 15_000

/** Bounded retry behavior: at most two ICE restarts per link. */
export const ICE_RESTART_LIMIT = 2

/** Base delay before restart attempt N is 2^N × base, capped by the timeout. */
export const RESTART_BACKOFF_BASE_MS = 1_000

export function connectionTimeoutMs(): number {
  return CONNECTION_TIMEOUT_MS
}
