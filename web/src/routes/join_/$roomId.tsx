import { createFileRoute, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useState } from 'react'
import { createRoom } from '#/lib/signaling'

export const Route = createFileRoute('/join_/$roomId')({
  component: JoinLayout,
})

const API_BASE = import.meta.env.VITE_JUPITER_API_URL ?? 'http://127.0.0.1:8787'

/**
 * Layout route for /join/$roomId.
 *
 * Renders the room landing page at /join/$roomId and yields to the child
 * session route (via <Outlet/>) at /join/$roomId/session.
 */
function JoinLayout() {
  const isSessionActive = useRouterState({
    select: (s) => s.location.pathname.endsWith('/session'),
  })
  if (isSessionActive) return <Outlet />

  return <JoinRoomContent />
}

function JoinRoomContent() {
  const { roomId } = Route.useParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  async function createNewRoom() {
    setError(null)
    try {
      const room = await createRoom(API_BASE)
      await navigate({ to: '/join/$roomId/session', params: { roomId: room.roomId } })
    } catch (err) {
      setError(String(err))
    }
  }

  return (
    <main className="page-wrap px-4 pb-8 pt-14">
      <section className="island-shell rise-in relative overflow-hidden rounded-[2rem] px-6 py-10 sm:px-10 sm:py-14">
        <p className="island-kicker mb-3">Room {roomId}</p>
        <h1 className="display-title mb-5 max-w-3xl text-4xl leading-[1.02] font-bold tracking-tight text-[var(--sea-ink)] sm:text-6xl">
          Join this Jupiter session.
        </h1>
        <p className="mb-8 max-w-2xl text-base text-[var(--sea-ink-soft)] sm:text-lg">
          Open this page on another device (or another browser window) and both
          peers will connect directly over a WebRTC DataChannel.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            href={`/join/${roomId}/session`}
            className="rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2.5 text-sm font-semibold text-[var(--lagoon-deep)] no-underline transition hover:-translate-y-0.5 hover:bg-[rgba(79,184,178,0.24)]"
          >
            Enter session
          </a>
          <button
            type="button"
            onClick={createNewRoom}
            className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)]"
          >
            Create a fresh room
          </button>
        </div>
        {error ? (
          <p className="mt-4 text-sm text-red-600">Error: {error}</p>
        ) : null}
      </section>
    </main>
  )
}
