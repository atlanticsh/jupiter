import { Hono } from "hono";
import type { Bindings } from "./types/bindings";
import { rooms } from "./routes/rooms";
import { RoomDurableObject } from "./durable/room";
import { ErrorCode } from "./lib/errors";
import { jsonError } from "./lib/responses";
import {
  appendCorsHeaders,
  corsPreflightResponse,
  isAllowedBrowserOrigin,
  isSecureRequest,
} from "./lib/request-security";

export { RoomDurableObject };

const app = new Hono<{ Bindings: Bindings }>().basePath("/api/v1");

app.use("*", async (c, next) => {
  if (!isSecureRequest(c.req.raw)) {
    return jsonError(c, ErrorCode.INVALID_MESSAGE, "HTTPS is required.", 400);
  }

  if (!isAllowedBrowserOrigin(c.req.raw, c.env.ALLOWED_ORIGINS)) {
    return jsonError(c, ErrorCode.INVALID_MESSAGE, "Origin is not allowed.", 403);
  }

  if (c.req.method === "OPTIONS") {
    return corsPreflightResponse(c.req.raw);
  }

  await next();
  c.res = appendCorsHeaders(c.res, c.req.raw);
});

app.get("/health", (c) => c.json({ status: "ok" }));
app.route("/rooms", rooms);

app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "Unknown route." } }, 404));

export default app;
