import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { LanguageSwitcher } from '#/components/LanguageSwitcher'
import { handlerCreateRoom } from '#/handlers/create-room'
import { handlerJoinRoom, ApiRequestError } from '#/handlers/join-room'
import { saveRoomMembership } from '#/lib/roomStorage'

export const Route = createFileRoute('/chat')({
  component: ChatHome,
})

function ChatHome() {
  const navigate = useNavigate()
  const [joinCode, setJoinCode] = useState('')
  const [createPassword, setCreatePassword] = useState('')
  const [joinPassword, setJoinPassword] = useState('')
  const [joinNeedsPassword, setJoinNeedsPassword] = useState(false)
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleCreate() {
    setError(null)
    setBusy('create')
    try {
      const room = await handlerCreateRoom(
        createPassword.length > 0 ? { password: createPassword } : {},
      )
      saveRoomMembership({
        roomId: room.roomId,
        joinToken: room.joinToken,
        hasPassword: room.hasPassword,
      })
      await navigate({ to: '/chat/$roomId', params: { roomId: room.roomId } })
    } catch (err) {
      setError(err instanceof ApiRequestError ? `${err.code}: ${err.message}` : String(err))
      setBusy(null)
    }
  }

  async function handleJoin() {
    setError(null)
    const code = joinCode.trim().toUpperCase()
    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
      setError('Enter a valid 8-character room code.')
      return
    }
    setBusy('join')
    try {
      const membership = await handlerJoinRoom({
        roomId: code,
        ...(joinPassword.length > 0 ? { password: joinPassword } : {}),
      })
      saveRoomMembership({
        roomId: membership.roomId,
        joinToken: membership.joinToken,
        hasPassword: membership.hasPassword,
      })
      await navigate({ to: '/chat/$roomId', params: { roomId: membership.roomId } })
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'INVALID_MESSAGE') {
        // Gated room: reveal the password field and let the user retry.
        setJoinNeedsPassword(true)
        setError('This room requires a password.')
      } else if (err instanceof ApiRequestError) {
        setError(`${err.code}: ${err.message}`)
      } else {
        setError(String(err))
      }
      setBusy(null)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-[var(--line)] bg-white/70 px-4 py-2.5 text-sm text-[var(--sea-ink)] outline-none transition focus:border-[rgba(50,143,151,0.5)]'

  return (
    <main className="page-wrap px-4 pb-16 pt-14">
      <LanguageSwitcher tone="light" className="fixed top-4 right-4 z-50" />
      <section className="island-shell rise-in mx-auto max-w-3xl rounded-[2rem] px-6 py-10 sm:px-10">
        <p className="island-kicker mb-2">Chat</p>
        <h1 className="display-title mb-8 text-3xl font-bold text-[var(--sea-ink)] sm:text-4xl">
          Start or join a conversation
        </h1>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Create card */}
          <div className="flex flex-col rounded-2xl border border-[var(--line)] bg-white/40 p-6">
            <h2 className="mb-1 text-lg font-semibold text-[var(--sea-ink)]">Create a room</h2>
            <p className="mb-4 text-sm text-[var(--sea-ink-soft)]">
              Get a fresh code to share. A password makes the room gated.
            </p>
            <label
              htmlFor="create-password"
              className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]"
            >
              Password (optional)
            </label>
            <input
              id="create-password"
              type="password"
              value={createPassword}
              onChange={(event) => setCreatePassword(event.target.value)}
              placeholder="Leave empty for an open room"
              className={`${inputClass} mb-4`}
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy !== null}
              className="mt-auto cursor-pointer rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2.5 text-sm font-semibold text-[var(--lagoon-deep)] transition hover:-translate-y-0.5 hover:bg-[rgba(79,184,178,0.24)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === 'create' ? 'Creating…' : 'Create room'}
            </button>
          </div>

          {/* Join card */}
          <div className="flex flex-col rounded-2xl border border-[var(--line)] bg-white/40 p-6">
            <h2 className="mb-1 text-lg font-semibold text-[var(--sea-ink)]">Join a room</h2>
            <p className="mb-4 text-sm text-[var(--sea-ink-soft)]">
              Enter the code someone shared with you.
            </p>
            <label
              htmlFor="join-code"
              className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]"
            >
              Room code
            </label>
            <input
              id="join-code"
              value={joinCode}
              onChange={(event) => {
                setJoinCode(event.target.value.toUpperCase())
                setJoinNeedsPassword(false)
              }}
              placeholder="e.g. 7FK2XP9Q"
              maxLength={8}
              className={`${inputClass} mb-4 font-mono uppercase tracking-widest`}
              autoComplete="off"
            />
            {joinNeedsPassword ? (
              <>
                <label
                  htmlFor="join-password"
                  className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]"
                >
                  Room password
                </label>
                <input
                  id="join-password"
                  type="password"
                  value={joinPassword}
                  onChange={(event) => setJoinPassword(event.target.value)}
                  className={`${inputClass} mb-4`}
                  autoComplete="off"
                />
              </>
            ) : null}
            <button
              type="button"
              onClick={handleJoin}
              disabled={busy !== null || joinCode.trim().length !== 8}
              className="mt-auto cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === 'join' ? 'Joining…' : 'Join room'}
            </button>
          </div>
        </div>

        {error ? <p className="mt-6 text-sm text-red-600">{error}</p> : null}
      </section>
    </main>
  )
}
