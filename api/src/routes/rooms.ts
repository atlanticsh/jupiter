import { Hono } from "hono";
import type { Bindings } from "../types/bindings";
import { roomIdParamSchema, roomStatusSchema } from "../schemas/room";
import { generateRoomId } from "../lib/ids";
import { errorResponse, jsonError, jsonOk } from "../lib/responses";
import { ErrorCode, invalidMessage } from "../lib/errors";

export const rooms = new Hono<{ Bindings: Bindings }>();

function roomStub(c: any, roomId: string) {
  return c.env.ROOM.getByName(roomId);
}

/** POST /rooms — create a room with a cryptographically secure random ID. */
rooms.post("/", async (c) => {
  try {
    const roomId = generateRoomId();
    const stub = roomStub(c, roomId);
    await stub.create(roomId);

    const url = new URL(c.req.url);
    const joinUrl = `${url.protocol}//${url.host}/join/${roomId}`;

    return jsonOk(c, { roomId, joinUrl }, 201);
  } catch (error) {
    return errorResponse(c, error);
  }
});

/** GET /rooms/:roomId — public room status. No internal state exposed. */
rooms.get("/:roomId", async (c) => {
  try {
    // Room IDs are case-insensitive in practice: normalize to upper-case.
    const parsedId = roomIdParamSchema.safeParse(c.req.param("roomId").toUpperCase());
    if (!parsedId.success) {
      throw invalidMessage("Malformed room ID.");
    }

    const stub = roomStub(c, parsedId.data);

    let status: unknown;
    try {
      status = await stub.status();
    } catch {
      return jsonError(c, ErrorCode.ROOM_NOT_FOUND, "Room not found.", 404);
    }

    if (status && typeof status === "object" && "roomId" in status) {
      return jsonOk(c, roomStatusSchema.parse(status));
    }
    return jsonError(c, ErrorCode.ROOM_NOT_FOUND, "Room not found.", 404);
  } catch (error) {
    return errorResponse(c, error);
  }
});

/**
 * GET /rooms/:roomId/socket — signaling WebSocket.
 *
 * The request is forwarded to the room's Durable Object, which owns the
 * upgrade, peer admission and all subsequent signaling traffic.
 */
rooms.get("/:roomId/socket", async (c) => {
  try {
    const parsedId = roomIdParamSchema.safeParse(c.req.param("roomId").toUpperCase());
    if (!parsedId.success) {
      throw invalidMessage("Malformed room ID.");
    }

    const stub = roomStub(c, parsedId.data);
    // The WebSocket upgrade must happen inside the Durable Object, so the raw
    // request is forwarded through its fetch() handler.
    const url = new URL(c.req.url);
    const doUrl = `${url.protocol}//room${parsedId.data}${url.pathname}/connect`;
    const doRequest = new Request(doUrl, c.req.raw);
    return await stub.fetch(doRequest);
  } catch (error) {
    return errorResponse(c, error);
  }
});
