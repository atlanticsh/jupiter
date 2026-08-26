/**
 * Local identity persistence.
 *
 * Stores the user's display name and the last room's capability data in
 * localStorage so returning to a room does not re-prompt. Nothing here is
 * a secret: the join token is an opaque, room-scoped capability that the
 * control plane can expire with the room itself.
 */

const IDENTITY_KEY = 'jupiter.identity.v1'
const ROOM_KEY_PREFIX = 'jupiter.room.v1.'

interface StoredIdentity {
  name: string
}

export interface StoredRoomMembership {
  roomId: string
  joinToken: string | null
  hasPassword: boolean
  savedAt: number
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? null : (JSON.parse(raw) as T)
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isBrowser()) return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage may be full or blocked; identity persistence is best effort.
  }
}

/** The saved display name, or the empty string when none was stored. */
export function loadDisplayName(): string {
  const identity = readJson<StoredIdentity>(IDENTITY_KEY)
  return typeof identity?.name === 'string' ? identity.name : ''
}

export function saveDisplayName(name: string): void {
  writeJson(IDENTITY_KEY, { name } satisfies StoredIdentity)
}

/** Membership for a room this browser created or joined before. */
export function loadRoomMembership(roomId: string): StoredRoomMembership | null {
  const membership = readJson<StoredRoomMembership>(ROOM_KEY_PREFIX + roomId.toUpperCase())
  if (
    membership === null ||
    typeof membership.roomId !== 'string' ||
    typeof membership.savedAt !== 'number'
  ) {
    return null
  }
  return membership
}

export function saveRoomMembership(membership: Omit<StoredRoomMembership, 'savedAt'>): void {
  writeJson(ROOM_KEY_PREFIX + membership.roomId.toUpperCase(), {
    ...membership,
    savedAt: Date.now(),
  } satisfies StoredRoomMembership)
}
