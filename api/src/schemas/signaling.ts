import { z } from "zod";

/**
 * Signaling protocol schemas.
 *
 * All WebSocket messages are validated before entering signaling logic.
 * Client-to-server and server-to-client messages are discriminated unions
 * on `type`.
 *
 * The protocol is platform-agnostic: no `desktop`, `android`, `host` or
 * `viewer` roles exist here. Peers are generic network participants.
 */

// ---------------------------------------------------------------------------
// Shared payload limits
// ---------------------------------------------------------------------------

/** Maximum serialized SDP payload size in bytes. */
export const MAX_SDP_BYTES = 64 * 1024;

/** Maximum size of any single signaling message in bytes. */
export const MAX_SIGNALING_MESSAGE_BYTES = 128 * 1024;

const sdpSchema = z.string().max(MAX_SDP_BYTES);

const iceCandidateSchema = z.object({
  candidate: z.string(),
  sdpMid: z.string().nullable().optional(),
  sdpMLineIndex: z.number().int().nonnegative().nullable().optional(),
  usernameFragment: z.string().nullable().optional(),
});

// ---------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------

export const signalMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("offer"),
    targetPeerId: z.string().min(1),
    sdp: sdpSchema,
  }),
  z.object({
    type: z.literal("answer"),
    targetPeerId: z.string().min(1),
    sdp: sdpSchema,
  }),
  z.object({
    type: z.literal("ice-candidate"),
    targetPeerId: z.string().min(1),
    candidate: iceCandidateSchema,
  }),
  z.object({
    type: z.literal("peer-ready"),
  }),
  z.object({
    type: z.literal("leave"),
  }),
]);

export type SignalMessage = z.infer<typeof signalMessageSchema>;

export type IceCandidate = z.infer<typeof iceCandidateSchema>;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("connected"),
    peerId: z.string(),
    peers: z.array(z.string()),
  }),
  z.object({
    type: z.literal("peer-joined"),
    peerId: z.string(),
  }),
  z.object({
    type: z.literal("peer-left"),
    peerId: z.string(),
  }),
  z.object({
    type: z.literal("room-full"),
  }),
  z.object({
    type: z.literal("room-closed"),
  }),
  z.object({
    type: z.literal("offer"),
    fromPeerId: z.string(),
    sdp: z.string(),
  }),
  z.object({
    type: z.literal("answer"),
    fromPeerId: z.string(),
    sdp: z.string(),
  }),
  z.object({
    type: z.literal("ice-candidate"),
    fromPeerId: z.string(),
    candidate: iceCandidateSchema,
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
