/** Shared URL helpers for origin and host checks. */

export function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Parse a comma-separated `ALLOWED_ORIGINS` value into exact origins.
 * Invalid entries are skipped: bad deployment configuration must never
 * broaden the allowlist.
 */
export function parseAllowedOrigins(value?: string): Set<string> {
  const origins = new Set<string>();
  if (value === undefined) return origins;

  for (const entry of value.split(",")) {
    const candidate = entry.trim();
    if (!candidate) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      // Skip malformed entries.
    }
  }
  return origins;
}
