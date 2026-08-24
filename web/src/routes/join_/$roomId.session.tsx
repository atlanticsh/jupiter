import { createFileRoute } from '@tanstack/react-router'
import { usePeerSession, type SessionState } from '#/lib/usePeerSession'

export const Route = createFileRoute('/join_/$roomId/session')({
  component: Session,
})

const API_BASE = import.meta.env.VITE_JUPITER_API_URL ?? 'http://127.0.0.1:8787'

const STATE_COLORS: Record<SessionState, string> = {
  idle: 'bg-slate-400',
  signaling: 'bg-amber-400',
  connecting: 'bg-amber-400',
  connected: 'bg-emerald-500',
  reconnecting: 'bg-amber-500',
  failed: 'bg-red-500',
  disconnected: 'bg-slate-500',
}

function Session() {
  const { roomId } = Route.useParams()
  const {
    sessionState,
    selfPeerId,
    remotePeerId,
    log,
    lastReceived,
    join,
    createAndJoin,
    sendPing,
    leave,
  } = usePeerSession(API_BASE)

  const active = sessionState !== 'idle' && sessionState !== 'disconnected'

  return (
    <main className="page-wrap px-4 pb-16 pt-14">
      <section className="island-shell rise-in rounded-[2rem] px-6 py-10 sm:px-10">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <span
            className={`inline-block h-3 w-3 rounded-full ${STATE_COLORS[sessionState]}`}
            aria-hidden
          />
          <p className="island-kicker m-0">M1 · DataChannel</p>
          <h1 className="display-title m-0 text-2xl font-bold text-[var(--sea-ink)] sm:text-3xl">
            Room {roomId}
          </h1>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <dl className="mb-6 space-y-2 text-sm text-[var(--sea-ink-soft)]">
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">State</dt>
                <dd>{sessionState}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">Self</dt>
                <dd className="font-mono text-xs">{selfPeerId ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">Remote</dt>
                <dd className="font-mono text-xs">{remotePeerId ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">
                  Last received
                </dt>
                <dd className="font-mono text-xs">{lastReceived ?? '—'}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-3">
              {!active ? (
                <>
                  <button
                    type="button"
                    onClick={() => join(roomId)}
                    className="cursor-pointer rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2.5 text-sm font-semibold text-[var(--lagoon-deep)] transition hover:-translate-y-0.5 hover:bg-[rgba(79,184,178,0.24)]"
                  >
                    Join room
                  </button>
                  <button
                    type="button"
                    onClick={createAndJoin}
                    className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)]"
                  >
                    New room
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={leave}
                  className="cursor-pointer rounded-full border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:-translate-y-0.5"
                >
                  Leave
                </button>
              )}
              <button
                type="button"
                onClick={sendPing}
                disabled={sessionState !== 'connected'}
                className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send ping
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-black/80 p-4 font-mono text-xs leading-5 text-emerald-200 shadow-inner">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-widest text-emerald-400/70">
                Event log
              </span>
              <span className="text-emerald-400/50">{log.length} events</span>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {log.length === 0 ? (
                <p className="text-emerald-400/40">
                  Waiting for events…
                </p>
              ) : (
                log.map((entry, i) => (
                  <p
                    key={`${entry.at}-${i}`}
                    className={
                      entry.kind === 'error'
                        ? 'text-red-300'
                        : entry.kind === 'data'
                          ? 'text-cyan-200'
                          : entry.kind === 'signal'
                            ? 'text-violet-300'
                            : ''
                    }
                  >
                    <span className="text-emerald-400/50">
                      {new Date(entry.at).toLocaleTimeString()}{' '}
                    </span>
                    {entry.text}
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
