import { api, ApiRequestError } from '#/lib/api'

export interface JoinRoomInput {
  roomId: string
  /** Required only when the room is gated. */
  password?: string
}

export interface JoinRoomResult {
  roomId: string
  hasPassword: boolean
  joinToken: string
}

interface JoinRoomApiBody {
  roomId: string
  hasPassword: boolean
  joinToken: string
}

/**
 * Exchange a room password (when the room is gated) for the WebSocket
 * capability token used by the signaling URL.
 *
 * Throws ApiRequestError with the stable control-plane code on failure:
 * ROOM_NOT_FOUND, INVALID_MESSAGE (wrong password), RATE_LIMITED.
 */
export async function handlerJoinRoom(input: JoinRoomInput): Promise<JoinRoomResult> {
  const roomId = input.roomId.trim().toUpperCase()

  const body = await api
    .post(`rooms/${roomId}/join`, {
      json: input.password !== undefined ? { password: input.password } : {},
    })
    .json<JoinRoomApiBody>()

  return {
    roomId: body.roomId,
    hasPassword: body.hasPassword,
    joinToken: body.joinToken,
  }
}

export { ApiRequestError }
