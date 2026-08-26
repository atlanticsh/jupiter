import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { useState } from 'react'
import { LanguageSwitcher } from '#/components/LanguageSwitcher'
import { createRoom } from '#/lib/signaling'
import * as m from '#/paraglide/messages.js'

export const Route = createFileRoute('/join_/$roomId')({
  component: JoinLayout,
})

const API_BASE =
  import.meta.env.VITE_JUPITER_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:8787/api/v1' : '/api/v1')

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
      <LanguageSwitcher
        tone="light"
        className="fixed top-4 right-4 z-50"
      />
      <section className="island-shell rise-in relative overflow-hidden rounded-[2rem] px-6 py-10 sm:px-10 sm:py-14">
        <p className="island-kicker mb-3">{m.room_kicker({ roomId })}</p>
        <h1 className="display-title mb-5 max-w-3xl text-4xl leading-[1.02] font-bold tracking-tight text-[var(--sea-ink)] sm:text-6xl">
          {m.room_join_title()}
        </h1>
        <p className="mb-8 max-w-2xl text-base text-[var(--sea-ink-soft)] sm:text-lg">
          {m.room_join_description()}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/join/$roomId/session"
            params={{ roomId }}
            className="rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2.5 text-sm font-semibold text-[var(--lagoon-deep)] no-underline transition hover:-translate-y-0.5 hover:bg-[rgba(79,184,178,0.24)]"
          >
            {m.action_enter_session()}
          </Link>
          <button
            type="button"
            onClick={createNewRoom}
            className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)]"
          >
            {m.action_create_fresh()}
          </button>
        </div>
        {error ? (
          <p className="mt-4 text-sm text-red-600">
            {m.error_prefix()}: {error}
          </p>
        ) : null}
      </section>
    </main>
  )
}
