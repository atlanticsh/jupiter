import ky, { type BeforeErrorHook } from 'ky'

/**
 * Control-plane HTTP client.
 *
 * The base URL follows the same resolution rule as the session routes:
 * an explicit VITE_JUPITER_API_URL wins; in dev we default to the local
 * wrangler server, in preview/prod to the same-origin /api/v1 mount.
 */
export const API_BASE =
  import.meta.env.VITE_JUPITER_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:8787/api/v1' : '/api/v1')

export interface RoomApiErrorBody {
  code: string
  message: string
}

/** Normalized control-plane error carrying the stable machine-readable code. */
export class ApiRequestError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, status: number, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.code = code
    this.status = status
  }
}

/**
 * Replace HTTP errors with our typed error so callers can branch on stable
 * codes like RATE_LIMITED or INVALID_MESSAGE. Ky pre-parses the response
 * body into error.data before beforeError hooks run (response.json() would
 * fail: the body is already consumed), so read from data.
 */
const normalizeHttpError: BeforeErrorHook = async ({ error }) => {
  const httpError = error as { response?: Response; data?: unknown }
  const response = httpError.response
  if (!(error instanceof Error) || !response) return error

  let code = 'INTERNAL_ERROR'
  let message = `Request failed with status ${response.status}.`
  const data = httpError.data
  if (typeof data === 'string') {
    try {
      const body = JSON.parse(data) as { error?: Partial<RoomApiErrorBody> }
      if (body.error?.code) code = body.error.code
      if (body.error?.message) message = body.error.message
    } catch {
      // Non-JSON body keeps the fallbacks.
    }
  } else if (typeof data === 'object' && data !== null && 'error' in data) {
    const body = data as { error?: Partial<RoomApiErrorBody> }
    if (body.error?.code) code = body.error.code
    if (body.error?.message) message = body.error.message
  }
  return new ApiRequestError(code, response.status, message)
}

export const api = ky.create({
  prefix: API_BASE,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
  hooks: {
    beforeError: [normalizeHttpError],
  },
})
