import { createFileRoute } from '@tanstack/react-router'
import { LanguageSwitcher } from '#/components/LanguageSwitcher'
import { usePeerSession, type SessionState } from '#/lib/usePeerSession'
import * as m from '#/paraglide/messages.js'

export const Route = createFileRoute('/join_/$roomId/session')({
  component: Session,
})

const API_BASE =
  import.meta.env.VITE_JUPITER_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:8787/api/v1' : '/api/v1')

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
    diagnostics,
    join,
    createAndJoin,
    sendPing,
    leave,
  } = usePeerSession(API_BASE)

  const active = sessionState !== 'idle' && sessionState !== 'disconnected'

  return (
    <main className="page-wrap px-4 pb-16 pt-14">
      <LanguageSwitcher
        tone="light"
        className="fixed top-4 right-4 z-50"
      />
      <section className="island-shell rise-in rounded-[2rem] px-6 py-10 sm:px-10">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <span
            className={`inline-block h-3 w-3 rounded-full ${STATE_COLORS[sessionState]}`}
            aria-hidden
          />
          <p className="island-kicker m-0">M1 · DataChannel</p>
          <h1 className="display-title m-0 text-2xl font-bold text-[var(--sea-ink)] sm:text-3xl">
            {m.session_room({ roomId })}
          </h1>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <dl className="mb-6 space-y-2 text-sm text-[var(--sea-ink-soft)]">
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">
                  {m.session_state()}
                </dt>
                <dd>{sessionState}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">
                  {m.session_self()}
                </dt>
                <dd className="font-mono text-xs">{selfPeerId ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">
                  {m.session_remote()}
                </dt>
                <dd className="font-mono text-xs">{remotePeerId ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="font-semibold text-[var(--sea-ink)]">
                  {m.session_last_received()}
                </dt>
                <dd className="font-mono text-xs">{lastReceived ?? '—'}</dd>
              </div>
            </dl>

            <dl className="mb-6 space-y-2 text-sm text-[var(--sea-ink-soft)]">
              <dt className="font-semibold text-[var(--sea-ink)]">
                {m.diagnostics_title()}
              </dt>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dd className="m-0">{m.diagnostics_ice_state()}</dd>
                <dt className="m-0 font-mono text-xs">
                  {diagnostics?.iceState ?? m.diagnostics_unknown()}
                </dt>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dd className="m-0">{m.diagnostics_connection_state()}</dd>
                <dt className="m-0 font-mono text-xs">
                  {diagnostics?.connectionState ?? m.diagnostics_unknown()}
                </dt>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dd className="m-0">{m.diagnostics_local_type()}</dd>
                <dt className="m-0 font-mono text-xs">
                  {diagnostics?.selectedLocalType ?? m.diagnostics_unknown()}
                </dt>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dd className="m-0">{m.diagnostics_remote_type()}</dd>
                <dt className="m-0 font-mono text-xs">
                  {diagnostics?.selectedRemoteType ?? m.diagnostics_unknown()}
                </dt>
              </div>
              <div className="flex justify-between gap-4 pb-2">
                <dd className="m-0">{m.diagnostics_rtt()}</dd>
                <dt className="m-0 font-mono text-xs">
                  {diagnostics?.rttMs != null
                    ? m.diagnostics_rtt_value({ rtt: diagnostics.rttMs })
                    : m.diagnostics_unknown()}
                </dt>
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
                    {m.session_join_room()}
                  </button>
                  <button
                    type="button"
                    onClick={createAndJoin}
                    className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)]"
                  >
                    {m.session_new_room()}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={leave}
                  className="cursor-pointer rounded-full border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:-translate-y-0.5"
                >
                  {m.session_leave()}
                </button>
              )}
              <button
                type="button"
                onClick={sendPing}
                disabled={sessionState !== 'connected'}
                className="cursor-pointer rounded-full border border-[rgba(23,58,64,0.2)] bg-white/50 px-5 py-2.5 text-sm font-semibold text-[var(--sea-ink)] transition hover:-translate-y-0.5 hover:border-[rgba(23,58,64,0.35)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {m.session_send_ping()}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-black/80 p-4 font-mono text-xs leading-5 text-emerald-200 shadow-inner">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-widest text-emerald-400/70">
                {m.session_event_log()}
              </span>
              <span className="text-emerald-400/50">
                {m.session_event_count({ count: log.length })}
              </span>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {log.length === 0 ? (
                <p className="text-emerald-400/40">
                  {m.session_waiting_events()}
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
