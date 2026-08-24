import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiError } from "./errors";

/**
 * Consistent JSON response helpers.
 *
 * Errors use the stable shape:
 *   { "error": { "code": "...", "message": "..." } }
 */

export function jsonOk<T>(c: Context, data: T, status: ContentfulStatusCode = 200): Response {
  return c.json(data, status);
}

export function jsonError(
  c: Context,
  code: string,
  message: string,
  status: ContentfulStatusCode,
): Response {
  return c.json({ error: { code, message } }, status);
}

export function errorResponse(c: Context, error: unknown): Response {
  if (error instanceof ApiError) {
    return jsonError(c, error.code, error.message, error.status as ContentfulStatusCode);
  }
  console.error("Unhandled error:", error);
  return jsonError(c, "INTERNAL_ERROR", "An unexpected error occurred.", 500);
}
