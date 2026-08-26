import { Hono } from "hono";
import type { Bindings } from "../types/bindings";
import {
  createRoomRequestSchema,
  createRoomResponseSchema,
  joinRoomRequestSchema,
  joinRoomResponseSchema,
  roomIdParamSchema,
  roomStatusSchema,
} from "../schemas/room";
import { ErrorCode, invalidMessage, roomNotFound } from "../lib/errors";
import { generateRoomId } from "../lib/ids";
import { errorResponse, jsonError, jsonOk } from "../lib/responses";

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

/**
 * POST /rooms — create a room with a cryptographically secure random ID.
 * An optional password turns the room into a gated room; the response then
 * carries the creator's join token.
 */
rooms.post("/", async (c) => {
  try {
    const outcome = await c.env.ROOM_CREATION_RATE_LIMITER.limit({
      key: `create-room:${rateLimitActor(c.req.raw)}`,
    });
    if (!outcome.success) {
      return jsonError(c, ErrorCode.RATE_LIMITED, "Room creation rate limit exceeded.", 429);
    }

    let password: string | undefined;
    const bodyText = await c.req.raw.text();
    if (bodyText.length > 0) {
      const parsedBody = createRoomRequestSchema.safeParse(JSON.parse(bodyText));
      if (!parsedBody.success) throw invalidMessage("Malformed room creation request.");
      password = parsedBody.data.password;
    }

    const roomId = generateRoomId();
    const stub = c.env.ROOM.getByName(roomId);
    const joinToken = await stub.create(roomId, password);

    const url = new URL(c.req.url);
    const response = createRoomResponseSchema.parse({
      roomId,
      joinUrl: `${url.protocol}//${url.host}/join/${roomId}`,
      ...(password !== undefined ? { joinToken } : {}),
      hasPassword: password !== undefined,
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

/**
 * POST /rooms/:roomId/join — exchange the room password (when the room has
 * one) for a WebSocket capability token.
 */
rooms.post("/:roomId/join", async (c) => {
  try {
    const roomId = roomIdFromParam(c.req.param("roomId"));

    // Join attempts are bounded per actor by the same limiter family as
    // creation: guessing passwords must be expensive.
    const outcome = await c.env.ROOM_CREATION_RATE_LIMITER.limit({
      key: `join-room:${rateLimitActor(c.req.raw)}`,
    });
    if (!outcome.success) {
      return jsonError(c, ErrorCode.RATE_LIMITED, "Too many join attempts. Retry later.", 429);
    }

    let password: string | undefined;
    const bodyText = await c.req.raw.text();
    if (bodyText.length > 0) {
      const parsedBody = joinRoomRequestSchema.safeParse(JSON.parse(bodyText));
      if (!parsedBody.success) throw invalidMessage("Malformed join request.");
      password = parsedBody.data.password;
    }

    const info = await c.env.ROOM.getByName(roomId).join(roomId, password);
    const response = joinRoomResponseSchema.parse({
      roomId: info.roomId,
      hasPassword: info.hasPassword,
      joinToken: info.joinToken,
    });
    return jsonOk(c, response, 200);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(ErrorCode.ROOM_NOT_FOUND)) {
      return jsonError(c, ErrorCode.ROOM_NOT_FOUND, "Room not found.", 404);
    }
    if (error instanceof Error && error.message.includes("password")) {
      // Deliberately vague: never reveal whether the room exists vs the
      // password being wrong beyond what ROOM_NOT_FOUND already covers.
      return jsonError(c, ErrorCode.INVALID_MESSAGE, "Invalid room password.", 403);
    }
    if (error instanceof Error && error.message.startsWith(ErrorCode.INVALID_MESSAGE)) {
      return jsonError(c, ErrorCode.INVALID_MESSAGE, "Malformed join request.", 400);
    }
    const notFound = roomNotFound();
    return jsonError(c, notFound.code, notFound.message, notFound.status as 404);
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
    // Forward any token query parameter to the Durable Object gate.
    const doUrl = new URL(`${url.protocol}//room${roomId}${url.pathname}/connect`);
    const token = new URL(c.req.raw.url).searchParams.get("token");
    if (token !== null) doUrl.searchParams.set("token", token);
    const doRequest = new Request(doUrl.toString(), c.req.raw);

    return await c.env.ROOM.getByName(roomId).fetch(doRequest);
  } catch (error) {
    return errorResponse(c, error);
  }
});
