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

export const roomStatusSchema = z
  .object({
    roomId: roomIdParamSchema,
    status: z.enum(["active", "expired"]),
    peerCount: z.number().int().nonnegative(),
  })
  .strict();

export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const createRoomResponseSchema = z
  .object({
    roomId: roomIdParamSchema,
    joinUrl: z.url(),
  })
  .strict();

export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;
