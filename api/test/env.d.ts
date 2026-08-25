// Type the test environment's bindings for `cloudflare:test`.
import type { RoomDurableObject } from "../src/durable/room";

declare module "cloudflare:test" {
  interface ProvidedEnv {
    ROOM: DurableObjectNamespace<RoomDurableObject>;
  }
}
