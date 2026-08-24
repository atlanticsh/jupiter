/**
 * Stable machine-readable error codes.
 *
 * Error responses never leak implementation details.
 */

export const ErrorCode = {
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  ROOM_FULL: "ROOM_FULL",
  ROOM_CLOSED: "ROOM_CLOSED",
  INVALID_MESSAGE: "INVALID_MESSAGE",
  INVALID_PEER: "INVALID_PEER",
  PEER_NOT_FOUND: "PEER_NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class ApiError extends Error {
  readonly code: ErrorCodeValue;
  readonly status: number;

  constructor(code: ErrorCodeValue, status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function roomNotFound(roomId?: string): ApiError {
  return new ApiError(
    ErrorCode.ROOM_NOT_FOUND,
    404,
    roomId ? `Room ${roomId} does not exist or has expired.` : "Room not found.",
  );
}

export function roomFull(maxPeers: number): ApiError {
  return new ApiError(
    ErrorCode.ROOM_FULL,
    409,
    `The room already has the maximum number of peers (${maxPeers}).`,
  );
}

export function roomClosed(): ApiError {
  return new ApiError(ErrorCode.ROOM_CLOSED, 410, "The room has been closed.");
}

export function invalidMessage(reason: string): ApiError {
  return new ApiError(ErrorCode.INVALID_MESSAGE, 400, reason);
}

export function invalidPeer(reason: string): ApiError {
  return new ApiError(ErrorCode.INVALID_PEER, 400, reason);
}

export function peerNotFound(peerId: string): ApiError {
  return new ApiError(
    ErrorCode.PEER_NOT_FOUND,
    404,
    `Peer ${peerId} is not connected to this room.`,
  );
}

export function internalError(): ApiError {
  return new ApiError(ErrorCode.INTERNAL_ERROR, 500, "An unexpected error occurred.");
}
