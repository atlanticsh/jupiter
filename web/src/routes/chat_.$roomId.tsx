import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Settings, Users } from 'lucide-react'
import { LanguageSwitcher } from '#/components/LanguageSwitcher'
import { usePeerSession } from '#/lib/usePeerSession'
import { loadDisplayName, loadRoomMembership, saveDisplayName } from '#/lib/roomStorage'

export const Route = createFileRoute('/chat_/$roomId')({
  component: ChatRoom,
})

const API_BASE =
  import.meta.env.VITE_JUPITER_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:8787/api/v1' : '/api/v1')

interface PeerNode {
  peerId: string
  state: 'connected' | 'connecting' | 'waiting'
}

/** SVG debug map of the current P2P topology (this peer + remote links). */
function ConnectionMap({
  selfPeerId,
  remotePeerId,
  sessionState,
}: {
  selfPeerId: string | null
  remotePeerId: string | null
  sessionState: string
}) {
  const nodes = useMemo<PeerNode[]>(() => {
    const list: PeerNode[] = []
    if (selfPeerId) list.push({ peerId: selfPeerId, state: 'connected' })
    if (remotePeerId) {
      list.push({
        peerId: remotePeerId,
        state: sessionState === 'connected' ? 'connected' : 'connecting',
      })
    }
    return list
  }, [selfPeerId, remotePeerId, sessionState])

  const width = 280
  const height = 150
  const positions =
    nodes.length === 2
      ? [
          { x: 70, y: height / 2 },
          { x: width - 70, y: height / 2 },
        ]
      : nodes.length === 1
        ? [{ x: width / 2, y: height / 2 }]
        : []

  const shortId = (peerId: string) => peerId.replace(/^peer_/, '').slice(0, 6)

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/40 p-4">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]">
        <Users className="size-3.5" />
        Connection map
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label="P2P connection map"
      >
        {nodes.length === 2 ? (
          <line
            x1={positions[0].x}
            y1={positions[0].y}
            x2={positions[1].x}
            y2={positions[1].y}
            stroke={sessionState === 'connected' ? '#34d399' : '#fbbf24'}
            strokeWidth="2"
            strokeDasharray={sessionState === 'connected' ? undefined : '6 4'}
          >
            {sessionState === 'connected' ? null : (
              <animate attributeName="stroke-dashoffset" from="20" to="0" dur="1s" repeatCount="indefinite" />
            )}
          </line>
        ) : null}

        {nodes.map((node, index) => {
          const position = positions[index]
          const color =
            node.state === 'connected' ? '#10b981' : node.state === 'connecting' ? '#f59e0b' : '#94a3b8'
          return (
            <g key={node.peerId}>
              <circle cx={position.x} cy={position.y} r="18" fill={color} opacity="0.15" />
              <circle
                cx={position.x}
                cy={position.y}
                r="10"
                fill={color}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={position.x}
                y={position.y + 32}
                textAnchor="middle"
                fontSize="10"
                fontFamily="monospace"
                fill="currentColor"
                opacity="0.7"
              >
                {shortId(node.peerId)}
              </text>
            </g>
          )
        })}

        {nodes.length === 0 ? (
          <text
            x={width / 2}
            y={height / 2}
            textAnchor="middle"
            fontSize="11"
            fill="currentColor"
            opacity="0.4"
          >
            not connected
          </text>
        ) : null}
      </svg>
    </div>
  )
}

function ChatRoom() {
  const { roomId } = Route.useParams()
  const {
    sessionState,
    selfPeerId,
    remotePeerId,
    log,
    lastReceived,
    diagnostics,
    join,
    sendPing,
    leave,
  } = usePeerSession(API_BASE)

  // Identity modal state; the saved name pre-fills the input.
  const [identityOpen, setIdentityOpen] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [showRoomId, setShowRoomId] = useState(false)
  const autoJoinRef = useRef(false)

  useEffect(() => {
    setDisplayName(loadDisplayName())
  }, [])

  // Auto-join using the stored membership when this browser created or
  // already joined the room before.
  useEffect(() => {
    if (autoJoinRef.current) return
    autoJoinRef.current = true
    const membership = loadRoomMembership(roomId)
    join(roomId, membership?.joinToken ?? null)
  }, [roomId, join])

  const handleSaveIdentity = useCallback(() => {
    saveDisplayName(displayName.trim())
    setIdentityOpen(false)
  }, [displayName])

  const active = sessionState !== 'idle' && sessionState !== 'disconnected'

  return (
    <main className="page-wrap relative min-h-screen px-4 pb-16 pt-14">
      <LanguageSwitcher tone="light" className="fixed top-4 right-4 z-50" />

      {/* Top-left identity button */}
      <button
        type="button"
        onClick={() => setIdentityOpen(true)}
        className="fixed top-4 left-4 z-50 flex cursor-pointer items-center gap-2 rounded-full border border-[var(--line)] bg-white/80 px-3 py-2 text-xs font-semibold text-[var(--sea-ink)] shadow-sm backdrop-blur transition hover:-translate-y-0.5"
      >
        <Settings className="size-4" />
        {loadDisplayName() || 'Set name'}
      </button>

      <section className="island-shell rise-in mx-auto max-w-5xl rounded-[2rem] px-6 py-8 sm:px-10">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <span
            className={`inline-block h-3 w-3 rounded-full ${
              sessionState === 'connected'
                ? 'bg-emerald-500'
                : sessionState === 'failed'
                  ? 'bg-red-500'
                  : 'bg-amber-400'
            }`}
            aria-hidden
          />
          <h1 className="display-title m-0 font-mono text-2xl font-bold tracking-widest text-[var(--sea-ink)]">
            {roomId}
          </h1>
          <button
            type="button"
            onClick={() => setShowRoomId((value) => !value)}
            className="cursor-pointer rounded-full border border-[var(--line)] bg-white/50 px-3 py-1 text-xs text-[var(--sea-ink-soft)] transition hover:-translate-y-0.5"
          >
            {showRoomId ? 'Hide ID' : 'Show room ID'}
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-6">
            {/* Connection map for debugging */}
            <ConnectionMap
              selfPeerId={selfPeerId}
              remotePeerId={remotePeerId}
              sessionState={sessionState}
            />

            {/* Diagnostics summary */}
            <dl className="space-y-2 text-sm text-[var(--sea-ink-soft)]">
              <div className="flex justify-between border-b border-[var(--line)] pb-2">
                <dt>Session</dt>
                <dd className="font-mono text-xs">{sessionState}</dd>
              </div>
              <div className="flex justify-between border-b border-[var(--line)] pb-2">
                <dt>Remote peer</dt>
                <dd className="font-mono text-xs">{remotePeerId ?? '—'}</dd>
              </div>
              {diagnostics ? (
                <>
                  <div className="flex justify-between border-b border-[var(--line)] pb-2">
                    <dt>ICE state</dt>
                    <dd className="font-mono text-xs">{diagnostics.iceState}</dd>
                  </div>
                  <div className="flex justify-between border-b border-[var(--line)] pb-2">
                    <dt>Path (local → remote)</dt>
                    <dd className="font-mono text-xs">
                      {diagnostics.selectedLocalType} → {diagnostics.selectedRemoteType}
                    </dd>
                  </div>
                  <div className="flex justify-between pb-2">
                    <dt>RTT</dt>
                    <dd className="font-mono text-xs">
                      {diagnostics.rttMs != null ? `${diagnostics.rttMs} ms` : '—'}
                    </dd>
                  </div>
                </>
              ) : null}
            </dl>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={sendPing}
                disabled={sessionState !== 'connected'}
                className="cursor-pointer rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2.5 text-sm font-semibold text-[var(--lagoon-deep)] transition hover:-translate-y-0.5 hover:bg-[rgba(79,184,178,0.24)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send ping
              </button>
              {active ? (
                <button
                  type="button"
                  onClick={leave}
                  className="cursor-pointer rounded-full border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:-translate-y-0.5"
                >
                  Leave
                </button>
              ) : null}
            </div>

            {lastReceived ? (
              <p className="text-sm text-[var(--sea-ink-soft)]">
                Last received: <span className="font-mono text-xs">{lastReceived}</span>
              </p>
            ) : null}
          </div>

          {/* Event log */}
          <div className="rounded-2xl border border-[var(--line)] bg-black/80 p-4 font-mono text-xs leading-5 text-emerald-200 shadow-inner">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-widest text-emerald-400/70">
                Event log
              </span>
              <span className="text-emerald-400/50">{log.length} events</span>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {log.length === 0 ? (
                <p className="text-emerald-400/40">Waiting for events…</p>
              ) : (
                log.map((entry, index) => (
                  <p
                    key={`${entry.at}-${index}`}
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

      {/* Identity modal */}
      {identityOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit your name"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIdentityOpen(false)
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-white p-6 shadow-xl">
            <h2 className="mb-1 text-lg font-semibold text-[var(--sea-ink)]">Your identity</h2>
            <p className="mb-4 text-sm text-[var(--sea-ink-soft)]">
              Saved on this device only.
            </p>

            <label
              htmlFor="display-name"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]"
            >
              Display name
            </label>
            <input
              id="display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="e.g. Alice"
              maxLength={64}
              className="mb-4 w-full rounded-xl border border-[var(--line)] bg-white/70 px-4 py-2.5 text-sm text-[var(--sea-ink)] outline-none transition focus:border-[rgba(50,143,151,0.5)]"
            />

            <label
              htmlFor="room-id-display"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--sea-ink-soft)]"
            >
              Room ID
            </label>
            <input
              id="room-id-display"
              value={roomId.toUpperCase()}
              readOnly
              className="mb-5 w-full rounded-xl border border-[var(--line)] bg-black/5 px-4 py-2.5 font-mono text-sm tracking-widest text-[var(--sea-ink)]"
            />

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIdentityOpen(false)}
                className="cursor-pointer rounded-full px-4 py-2 text-sm font-semibold text-[var(--sea-ink-soft)] transition hover:text-[var(--sea-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveIdentity}
                className="cursor-pointer rounded-full border border-[rgba(50,143,151,0.3)] bg-[rgba(79,184,178,0.14)] px-5 py-2 text-sm font-semibold text-[var(--lagoon-deep)] transition hover:bg-[rgba(79,184,178,0.24)]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  )
}
