import { z } from "zod";

/**
 * Room-related schemas, validated at every external boundary.
 */

export const roomIdParamSchema = z
  .string()
  .regex(/^[A-Z2-9]{8}$/, "roomId must be 8 characters from the set A-Z / 2-9 (no I, O, 0, 1)");

export type RoomIdParam = z.infer<typeof roomIdParamSchema>;

export const roomStatusSchema = z.object({
  roomId: z.string(),
  status: z.enum(["active", "expired"]),
  peerCount: z.number().int().nonnegative(),
  maxPeers: z.number().int().positive(),
});

export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const createRoomResponseSchema = z.object({
  roomId: z.string(),
  joinUrl: z.string(),
});

export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;
