import { Hono } from "hono";
import type { Bindings } from "../types/bindings";
import { createRoomResponseSchema, roomIdParamSchema, roomStatusSchema } from "../schemas/room";
import { generateRoomId } from "../lib/ids";
import { errorResponse, jsonError, jsonOk } from "../lib/responses";
import { ErrorCode, invalidMessage } from "../lib/errors";

export const rooms = new Hono<{ Bindings: Bindings }>();

function roomIdFromParam(value: string): string {
  const parsed = roomIdParamSchema.safeParse(value.toUpperCase());
  if (!parsed.success) throw invalidMessage("Malformed room ID.");
  return parsed.data;
}

function rateLimitActor(request: Request): string {
  return (
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Real-IP") ??
    request.headers.get("Origin") ??
    "anonymous"
  );
}

/** POST /rooms — create a room with a cryptographically secure random ID. */
rooms.post("/", async (c) => {
  try {
    const outcome = await c.env.ROOM_CREATION_RATE_LIMITER.limit({
      key: `create-room:${rateLimitActor(c.req.raw)}`,
    });
    if (!outcome.success) {
      return jsonError(c, ErrorCode.RATE_LIMITED, "Room creation rate limit exceeded.", 429);
    }

    const roomId = generateRoomId();
    const stub = c.env.ROOM.getByName(roomId);
    await stub.create(roomId);

    const url = new URL(c.req.url);
    const response = createRoomResponseSchema.parse({
      roomId,
      joinUrl: `${url.protocol}//${url.host}/join/${roomId}`,
    });

    return jsonOk(c, response, 201);
  } catch (error) {
    return errorResponse(c, error);
  }
});

/** GET /rooms/:roomId — public room status. No internal state exposed. */
rooms.get("/:roomId", async (c) => {
  try {
    const roomId = roomIdFromParam(c.req.param("roomId"));
    const status = await c.env.ROOM.getByName(roomId).status();

    if (status === null) {
      return jsonError(c, ErrorCode.ROOM_NOT_FOUND, "Room not found.", 404);
    }
    return jsonOk(c, roomStatusSchema.parse(status));
  } catch (error) {
    return errorResponse(c, error);
  }
});

/** GET /rooms/:roomId/socket — hibernatable signaling WebSocket. */
rooms.get("/:roomId/socket", async (c) => {
  try {
    if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
      return jsonError(c, ErrorCode.INVALID_MESSAGE, "WebSocket upgrade required.", 426);
    }

    const roomId = roomIdFromParam(c.req.param("roomId"));
    const url = new URL(c.req.url);
    const doUrl = `${url.protocol}//room${roomId}${url.pathname}/connect`;
    const doRequest = new Request(doUrl, c.req.raw);

    return await c.env.ROOM.getByName(roomId).fetch(doRequest);
  } catch (error) {
    return errorResponse(c, error);
  }
});
