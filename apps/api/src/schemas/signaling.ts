import { z } from "zod";
import { peerIdSchema } from "./room";

/**
 * Signaling protocol schemas.
 *
 * All control-plane boundaries use the same byte-aware, platform-agnostic
 * definitions. No media payload is accepted here.
 */

export const MAX_SDP_BYTES = 64 * 1024;
export const MAX_ICE_CANDIDATE_BYTES = 8 * 1024;
export const MAX_SIGNALING_MESSAGE_BYTES = 128 * 1024;
export const MAX_DISCOVERY_PEERS = 1024;

const encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return encoder.encode(value).byteLength;
}

function withinUtf8Bytes(max: number) {
  return (value: string) => utf8ByteLength(value) <= max;
}

const sdpSchema = z.string().refine(withinUtf8Bytes(MAX_SDP_BYTES), {
  message: `SDP exceeds ${MAX_SDP_BYTES} UTF-8 bytes`,
});

const nullableShortString = z.string().max(256).nullable().optional();

export const iceCandidateSchema = z
  .object({
    candidate: z.string().refine(withinUtf8Bytes(MAX_ICE_CANDIDATE_BYTES), {
      message: `ICE candidate exceeds ${MAX_ICE_CANDIDATE_BYTES} UTF-8 bytes`,
    }),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().nonnegative().max(65_535).nullable().optional(),
    usernameFragment: nullableShortString,
  })
  .strict()
  .refine(
    (candidate) => utf8ByteLength(JSON.stringify(candidate)) <= MAX_ICE_CANDIDATE_BYTES,
    `serialized ICE candidate exceeds ${MAX_ICE_CANDIDATE_BYTES} UTF-8 bytes`,
  );

export const signalMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("offer"),
      targetPeerId: peerIdSchema,
      sdp: sdpSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("answer"),
      targetPeerId: peerIdSchema,
      sdp: sdpSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("ice-candidate"),
      targetPeerId: peerIdSchema,
      candidate: iceCandidateSchema,
    })
    .strict(),
  z.object({ type: z.literal("leave") }).strict(),
]);

export type SignalMessage = z.infer<typeof signalMessageSchema>;
export type IceCandidate = z.infer<typeof iceCandidateSchema>;

const serverSdpMessage = {
  fromPeerId: peerIdSchema,
  sdp: sdpSchema,
};

export const serverMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("connected"),
      peerId: peerIdSchema,
      peers: z.array(peerIdSchema).max(MAX_DISCOVERY_PEERS),
    })
    .strict(),
  z.object({ type: z.literal("peer-joined"), peerId: peerIdSchema }).strict(),
  z.object({ type: z.literal("peer-left"), peerId: peerIdSchema }).strict(),
  z.object({ type: z.literal("room-closed") }).strict(),
  z.object({ type: z.literal("offer"), ...serverSdpMessage }).strict(),
  z.object({ type: z.literal("answer"), ...serverSdpMessage }).strict(),
  z
    .object({
      type: z.literal("ice-candidate"),
      fromPeerId: peerIdSchema,
      candidate: iceCandidateSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("error"),
      code: z.string().min(1).max(64),
      message: z.string().min(1).max(512),
    })
    .strict(),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
