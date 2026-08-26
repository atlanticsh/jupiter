/**
 * Room password hashing.
 *
 * Passwords are never stored or logged: the Durable Object keeps only a
 * PBKDF2-SHA256 hash with a per-room random salt. Verification is
 * constant-time over the derived bytes. Iterations are tuned for the
 * Workers CPU budget — this is a room-entry gate, not a credential store,
 * and the control plane never sees media.
 */

import type { RoomPassword } from "../schemas/room";

const PBKDF2_ITERATIONS = 100_000;
const HASH_LENGTH_BYTES = 32;
const SALT_LENGTH_BYTES = 16;

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password) as BufferSource,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
    },
    key,
    HASH_LENGTH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Constant-time comparison; both inputs must be same-length hex. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface PasswordRecord {
  /** Hex-encoded random salt. */
  salt: string;
  /** Hex-encoded PBKDF2-SHA256 derivation. */
  hash: string;
}

export async function hashRoomPassword(password: RoomPassword): Promise<PasswordRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const hash = await derive(password, salt);
  return { salt: bytesToHex(salt), hash: bytesToHex(hash) };
}

export async function verifyRoomPassword(
  password: RoomPassword,
  record: PasswordRecord,
): Promise<boolean> {
  const candidate = await derive(password, hexToBytes(record.salt));
  return timingSafeEqual(bytesToHex(candidate), record.hash);
}
