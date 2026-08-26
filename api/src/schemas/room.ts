import { z } from "zod";

/** Shareable room IDs omit characters that are easy to confuse. */
export const roomIdParamSchema = z
  .string()
  .regex(/^[A-HJ-NP-Z2-9]{8}$/, "roomId must be 8 characters and must not contain I, O, 0, or 1");

export type RoomIdParam = z.infer<typeof roomIdParamSchema>;

/** Ephemeral peer IDs use the same unambiguous alphabet. */
export const peerIdSchema = z
  .string()
  .regex(/^peer_[A-HJ-NP-Z2-9]{16}$/, "peerId must be an ephemeral Jupiter peer identifier");

/**
 * Room passwords are optional and bounded: long enough to be meaningful,
 * short enough for any reasonable input field. The plaintext never leaves
 * this schema boundary — only its hash is stored.
 */
export const roomPasswordSchema = z.string().min(4).max(128);

export type RoomPassword = z.infer<typeof roomPasswordSchema>;

/** Opaque single-room capability token issued on create/join. */
export const joinTokenSchema = z
  .string()
  .regex(/^[A-HJ-NP-Z2-9]{32}$/, "joinToken must be an opaque room capability token");

export type JoinToken = z.infer<typeof joinTokenSchema>;

export const roomStatusSchema = z
  .object({
    roomId: roomIdParamSchema,
    status: z.enum(["active", "expired"]),
    peerCount: z.number().int().nonnegative(),
  })
  .strict();

export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const createRoomRequestSchema = z
  .object({
    password: roomPasswordSchema.optional(),
  })
  .strict();

export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

export const joinRoomRequestSchema = z
  .object({
    password: roomPasswordSchema.optional(),
  })
  .strict();

export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;

export const createRoomResponseSchema = z
  .object({
    roomId: roomIdParamSchema,
    joinUrl: z.url(),
    /** Present when the room was created with a password. */
    joinToken: joinTokenSchema.optional(),
    hasPassword: z.boolean(),
  })
  .strict();

export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;

export const joinRoomResponseSchema = z
  .object({
    roomId: roomIdParamSchema,
    hasPassword: z.boolean(),
    joinToken: joinTokenSchema,
  })
  .strict();

export type JoinRoomResponse = z.infer<typeof joinRoomResponseSchema>;
