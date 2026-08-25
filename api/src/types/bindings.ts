import type { RoomDurableObject } from "../durable/room";

export type Bindings = {
  ROOM: DurableObjectNamespace<RoomDurableObject>;
  ROOM_CREATION_RATE_LIMITER: RateLimit;
  ALLOWED_ORIGINS?: string;
};
