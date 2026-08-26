/**
 * Random identifier generation.
 *
 * Room IDs are short, shareable and resistant to casual guessing.
 * Peer IDs are longer and exist only for the lifetime of a session.
 */

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PEER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const ROOM_ID_LENGTH = 8;
const PEER_ID_LENGTH = 16;

function randomString(alphabet: string, length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/** Generate a cryptographically secure room ID, e.g. `7FK2XP9Q`. */
export function generateRoomId(): string {
  return randomString(ROOM_ALPHABET, ROOM_ID_LENGTH);
}

/** Generate an ephemeral peer ID, e.g. `peer_01J8K3M5N7Q9S2T4`. */
export function generatePeerId(): string {
  return `peer_${randomString(PEER_ALPHABET, PEER_ID_LENGTH)}`;
}

const JOIN_TOKEN_LENGTH = 32;

/**
 * Generate the opaque capability token issued when a room is created or
 * joined with its password. It proves knowledge of the room password at
 * the WebSocket gate without ever carrying the password itself.
 */
export function generateJoinToken(): string {
  return randomString(ROOM_ALPHABET, JOIN_TOKEN_LENGTH);
}
