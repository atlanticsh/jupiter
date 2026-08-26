import { api } from '#/lib/api'

export interface CreateRoomInput {
  /** Optional room password; when set, the room becomes gated. */
  password?: string
}

export interface CreateRoomResult {
  roomId: string
  joinUrl: string
  hasPassword: boolean
  /** Present only for gated rooms; proves knowledge of the password. */
  joinToken: string | null
}

interface CreateRoomApiBody {
  roomId: string
  joinUrl: string
  hasPassword: boolean
  joinToken?: string
}

/**
 * Create a room through the control plane.
 *
 * Throws ApiRequestError with the stable control-plane code on failure
 * (RATE_LIMITED, INVALID_MESSAGE, ...).
 */
export async function handlerCreateRoom(input: CreateRoomInput = {}): Promise<CreateRoomResult> {
  const body = await api
    .post('rooms', {
      json: input.password !== undefined ? { password: input.password } : undefined,
    })
    .json<CreateRoomApiBody>()

  return {
    roomId: body.roomId,
    joinUrl: body.joinUrl,
    hasPassword: body.hasPassword,
    joinToken: body.joinToken ?? null,
  }
}
