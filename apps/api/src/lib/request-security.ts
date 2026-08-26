import { isLoopbackHostname, parseAllowedOrigins } from "./urls";

/** Production requests must use HTTPS; loopback HTTP remains available to Wrangler/Vite. */
export function isSecureRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  if (isLoopbackHostname(url.hostname)) return true;
  if (isLoopbackHostname(request.headers.get("CF-Connecting-IP") ?? "")) return true;

  const host = request.headers.get("Host");
  if (host === null) return false;
  try {
    return isLoopbackHostname(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

/**
 * Missing Origin is valid for non-browser clients; browser Origins must match
 * an entry of the ALLOWED_ORIGINS environment variable (comma-separated,
 * exact origins, e.g. `https://jupiter.atlantic.sh,http://localhost:3000`).
 * An unset or empty variable denies every cross-origin browser request.
 */
export function isAllowedBrowserOrigin(request: Request, configured?: string): boolean {
  const origin = request.headers.get("Origin");
  if (origin === null) return true;

  try {
    const normalized = new URL(origin).origin;
    if (normalized === new URL(request.url).origin) return true;
    return parseAllowedOrigins(configured).has(normalized);
  } catch {
    return false;
  }
}

export function appendCorsHeaders(response: Response, request: Request): Response {
  const origin = request.headers.get("Origin");
  if (origin === null || response.status === 101) return response;

  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", new URL(origin).origin);
  headers.append("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function corsPreflightResponse(request: Request): Response {
  const response = new Response(null, { status: 204 });
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type");
  response.headers.set("Access-Control-Max-Age", "86400");
  return appendCorsHeaders(response, request);
}
