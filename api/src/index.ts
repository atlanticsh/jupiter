import { Hono } from "hono";
import type { Bindings } from "./types/bindings";
import { rooms } from "./routes/rooms";
import { RoomDurableObject } from "./durable/room";

export { RoomDurableObject };

const app = new Hono<{ Bindings: Bindings }>();

app.basePath("/api/v1")

app.get("/health", (c) => c.json({ status: "ok" }));

app.route("/rooms", rooms);

app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "Unknown route." } }, 404));

export default app;
