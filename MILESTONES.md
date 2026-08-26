# Jupiter — Milestones

## Objective

Build Jupiter incrementally as a **peer-owned, web-first P2P communication system**.

The media architecture is defined in
[`docs/p2p-hybrid-architecture.md`](docs/p2p-hybrid-architecture.md):

```text
VOICE
→ direct P2P mesh
→ latency-sensitive
→ preserved before screen quality

SCREEN SHARE
→ direct P2P while practical
→ shallow peer-relay overlay when useful
→ bandwidth-sensitive
→ adaptive quality
```

The control plane coordinates discovery, negotiation, and topology. It does not
carry normal media.

---

# Architecture Contract

Every milestone must preserve these rules:

1. **Peers are generic.** Platform, media capability, and temporary topology
   assignment are separate concepts.
2. **Voice is a direct P2P mesh.** Jupiter does not introduce an SFU for normal
   voice transport.
3. **Screen sharing starts direct.** A source sends directly to each viewer
   while its upload and connection quality are sufficient.
4. **Screen sharing may use peer relays.** Capable peers can redistribute a
   screen track through a shallow overlay of approximately one or two relay
   hops.
5. **TURN and peer relay are different.** TURN is a connectivity fallback for
   one WebRTC path; a peer relay is an application-selected participant in the
   screen-distribution topology.
6. **There is no artificial participant limit.** Rooms with three to five peers
   are the optimized target. Larger rooms remain supported as best effort.
7. **Quality follows measured conditions.** Bandwidth, topology, device
   performance, and network stability determine quality—not room size alone.
8. **WebRTC remains the transport foundation.** Build policy on top of WebRTC
   instead of replacing its NAT traversal, congestion control, encryption,
   recovery, jitter handling, or codec negotiation.
9. **One major source of complexity per milestone.** A milestone starts only
   after the preceding gate is stable.

Resource protections such as rate limits, message-size limits, and bounded
control-plane work remain required. They must not become a product-level
participant cap.

---

# Architecture Migration Gate — Before M2

M0 and M1 were initially validated under the former five-peer room rule. The
new architecture retires that rule.

Before M2 begins:

- remove the fixed participant cap from room state, schemas, API responses,
  client copy, and tests;
- do not reject a sixth peer solely because five peers are already present;
- remove `maximumParticipants = 5` and equivalent constants;
- retain rate limits, message-size limits, room expiration, and dead-peer
  cleanup;
- keep the M0 signaling suite and M1 two-browser DataChannel regression green.

## Definition of done

The control plane admits peers without a product-level room-size ceiling, and
all existing two-peer signaling/DataChannel behavior remains stable.

---

# M0 — Control Plane / Signaling

## Objective

Allow generic peers to discover each other through an ephemeral room.

## Scope

- Cloudflare Workers, Hono, and Durable Objects
- Hibernatable WebSockets
- Room creation and join
- Random, shareable `roomId`
- Ephemeral `peerId`
- Peer presence and join/leave events
- Validated SDP, ICE, and control-message routing
- Room expiration and dead-peer cleanup
- Stable machine-readable errors

## Does not include

- `RTCPeerConnection`
- DataChannel
- STUN or TURN configuration
- Audio or screen media
- Topology selection
- Accounts or persistent user data
- A participant-count ceiling

## Validation

```text
Peer A ── WebSocket ──┐
                      ├── Cloudflare control plane
Peer B ── WebSocket ──┘
```

Every peer must:

1. receive a distinct ephemeral identity;
2. observe current membership and join/leave events;
3. exchange only validated, explicitly typed signaling payloads;
4. disconnect without leaving corrupted room state.

## Definition of done

Generic peers can enter the same room and exchange validated signaling
payloads. The Worker and Durable Object route metadata only.

---

# M1 — Two-Peer WebRTC DataChannel

## Objective

Establish a direct WebRTC connection between two browser peers before adding
media.

## Scope

- `RTCPeerConnection`
- SDP offer and answer
- ICE candidate exchange
- WebRTC DataChannel
- Connection-state handling
- Bidirectional data messages
- Clean disconnect detection

## Validation

```text
Peer A                         Peer B
   │                              │
   │──── signaling via Worker ────│
   │                              │
   │══════ WebRTC DataChannel ════│
   │                              │
   │────────── ping ─────────────>│
   │<───────── pong ──────────────│
```

## Definition of done

- DataChannel reaches `open` in two independent browser contexts.
- `ping` and `pong` work bidirectionally.
- DataChannel messages do not pass through the Worker.
- Disconnect state is detected correctly.

---

# M2 — Direct Cross-Network Connectivity

## Objective

Make the existing two-peer DataChannel work across real networks when a direct
candidate pair is possible.

## Scope

- ICE gathering
- STUN
- Public candidate discovery
- Candidate-pair selection
- Connection timeout
- ICE restart and bounded retry behavior
- Basic connection diagnostics

## Test matrix

- Same LAN
- Different Wi-Fi networks
- Home Wi-Fi ↔ mobile hotspot
- Fixed broadband ↔ 4G/5G

## Observability

Expose at least:

```text
ICE state
connection state
selected candidate type
RTT
```

Do not log complete ICE candidates or IP addresses.

## Definition of done

Two browser peers on different networks establish a DataChannel through a
direct WebRTC candidate pair when their networks permit it.

---

# M3 — TURN Connectivity Fallback

## Objective

Connect two peers when a direct candidate pair cannot be established.

## Scope

- TURN credentials and configuration
- Relay candidates
- Direct-versus-TURN path detection
- TURN fallback
- ICE restart and reconnect policy
- Predictable failure states

## Required states

```text
connecting
connected-direct
connected-turn
reconnecting
disconnected
failed
```

`connected-turn` describes infrastructure-assisted connectivity. It must not be
confused with a peer-relay screen topology.

## Definition of done

Jupiter:

1. prefers direct P2P;
2. uses TURN only when required;
3. reports whether the active WebRTC path is direct or TURN-relayed;
4. fails predictably when no candidate pair succeeds.

---

# M4 — Web-First Cross-Device Validation

## Objective

Prove that one platform-agnostic web protocol works across desktop, mobile, and
tablet browsers.

## Scope

- Responsive browser client
- Mobile-browser signaling and DataChannel behavior
- Background/foreground lifecycle handling
- Permission and autoplay handling
- Same room, identity, signaling, and peer semantics on every device

## Test order

1. Desktop browser ↔ desktop/laptop browser
2. Desktop browser ↔ Android browser
3. Desktop browser ↔ tablet browser
4. Mobile browser ↔ mobile browser where supported

## Important rule

Do not introduce signaling roles such as `desktop`, `android`, `host`, or
`viewer`. Platform-specific UI and browser workarounds are allowed; protocol
roles based on platform are not.

## Definition of done

Desktop and mobile/tablet browsers establish the same DataChannel session with
the same server protocol and peer semantics.

---

# M5 — Two-Peer Voice

## Objective

Add low-latency bidirectional voice between two peers over the existing WebRTC
session.

## Scope

- Microphone capture
- WebRTC audio tracks
- Receive and playback path
- Mute and unmute
- Permission and device-error states
- Audio-level and transport metrics

## Codec baseline

Prefer Opus, initially around `32–64 Kbps`, while allowing WebRTC negotiation to
select the supported profile.

## Metrics

- RTT
- packet loss
- jitter
- audio level
- interruption count or duration

## Definition of done

Two peers hold a stable bidirectional voice conversation over the established
WebRTC path, including direct and TURN-fallback test cases.

---

# M6 — Direct Screen-Sharing Pipeline

## Objective

Prove the complete screen-capture and display pipeline with one source and one
receiver.

## Scope

- `getDisplayMedia()`
- Screen/window `MediaStreamTrack`
- WebRTC sender and receiver
- Remote `<video>` rendering
- Start and stop lifecycle
- Permission-denied and track-ended states
- Initial resolution, FPS, and bitrate controls

## Initial profile

Start with a conservative pipeline target:

```text
1280 × 720
30 FPS
approximately 1–2 Mbps
```

This is a starting point, not a fixed quality promise.

## Definition of done

One browser peer continuously displays another peer's shared screen through a
direct WebRTC media path, and both peers handle start/stop and failure states
cleanly.

---

# M7 — Receiver Capabilities and WebRTC Telemetry

## Objective

Collect the inputs needed for quality adaptation and future relay selection
without assigning media behavior by platform label.

## Scope

- Receiver viewport and device-pixel ratio
- Supported codec capabilities
- Data-saver or explicit quality preference
- `RTCPeerConnection.getStats()` sampling
- Normalized per-peer telemetry
- Lightweight diagnostics UI

## Required telemetry

```text
RTT
packet loss
jitter
available outgoing bitrate
actual bitrate
frames encoded and decoded
frames dropped
decode performance
connection state
```

A `deviceType` hint may be supporting metadata. It must never be the sole input
for quality or topology decisions.

## Definition of done

A sender receives negotiated receiver capabilities and obtains stable,
time-stamped WebRTC telemetry without logging SDP, complete ICE candidates, or
IP addresses.

---

# M8 — Adaptive Screen Quality

## Objective

Adapt screen-share quality to measured network and receiver conditions.

## Quality policy

1. Change bitrate most frequently.
2. Lower resolution only after sustained degradation.
3. Lower FPS only when bitrate and resolution changes are insufficient.
4. Recover bitrate slowly.
5. Raise resolution only after sustained improvement.

## Starting ladder

| Condition | Resolution | FPS | Approximate bitrate |
|---|---:|---:|---:|
| Excellent | 1080p | 30 | 3–5 Mbps |
| Good | 1080p | 30 | 2–3 Mbps |
| Medium | 720p | 30 | 1–2 Mbps |
| Poor | 720p | 24–30 | 700 Kbps–1 Mbps |
| Very poor | 480p/540p | 24 | 400–700 Kbps |

These profiles are initial policy points, not service guarantees.

## Scope

- `RTCRtpSender.setParameters()` where supported
- Bitrate controller
- Resolution/FPS profile changes
- Hysteresis and minimum dwell times
- Receiver-aware initial profile
- Quality-state diagnostics

## Definition of done

Under controlled degradation and recovery, bitrate responds quickly while
resolution changes less frequently and does not oscillate between profiles.
The receiver remains playable throughout supported transitions.

---

# M9 — Voice Priority Under Concurrent Screen Share

## Objective

Preserve conversation quality when voice and screen sharing compete for
bandwidth.

## Required priority

```text
1. Voice
2. Signaling and topology control
3. Screen-share bitrate
4. Screen-share resolution
5. Screen-share FPS
```

## Scope

- Concurrent voice and screen tracks
- Shared congestion-state observation
- Screen-quality backoff triggered before voice becomes unusable
- Media continuity through quality changes
- User-visible degraded-connection state

## Definition of done

During repeatable bandwidth restriction and packet-loss tests, voice remains
intelligible and connected while the screen controller reduces bitrate,
resolution, and FPS in the required order.

---

# M10 — Multi-Peer Connection Foundation

## Objective

Extend room and client state from two peers to a dynamic set of peers without
introducing a participant cap.

## Scope

- One peer connection per remote peer where required
- Join during an active session
- Leave during an active session
- Per-peer lifecycle and stats
- Renegotiation without disturbing unrelated peers
- Control-plane membership without `maxPeers`

## Validation targets

```text
2 peers   → two-peer regressions remain green
3–5 peers → optimized and repeatedly tested
6+ peers  → admitted and supported as best effort
```

The sixth peer must not be rejected because of room size. Quality is determined
by measured resources and topology.

## Definition of done

Peers can join and leave a live room without corrupting existing connections,
and the control plane has no fixed participant-count rule.

---

# M11 — Direct P2P Voice Mesh

## Objective

Extend voice from one pair to a direct mesh among room participants.

## Architecture

For `N` participants, each peer can maintain up to `N - 1` direct voice
connections.

## Scope

- Audio track negotiation with every remote peer
- Independent mute/playback state per peer
- Per-peer audio metrics
- Join/leave handling during conversation
- Best-effort behavior beyond the optimized room size

## Definition of done

Three to five peers sustain a stable direct voice mesh with observable per-peer
quality. Six or more peers are admitted and operate best effort without an SFU
or hard room-size rejection.

---

# M12 — Direct Multi-Peer Screen Distribution

## Objective

Use direct P2P fan-out as the default screen topology while the source has
sufficient upload capacity.

## Architecture

```text
        Viewer B
            ↑
Viewer C ← Source A → Viewer D
            ↓
        Viewer E
```

## Scope

- One direct outgoing screen track per viewer
- Source upload and outgoing-stream accounting
- Per-viewer receive health
- Late join and leave handling
- Source-constrained state detection
- Direct topology instructions through signaling

## Definition of done

A source shares its screen directly with multiple viewers, and telemetry can
distinguish a healthy direct fan-out from a source-constrained one.

---

# Small-Room MVP Gate

Jupiter reaches its small-room MVP after M12 when:

1. room creation, discovery, and signaling are stable;
2. direct connectivity is preferred and TURN works as fallback;
3. the web client works across desktop and mobile/tablet browsers;
4. voice uses direct P2P connections;
5. screen sharing uses direct P2P distribution;
6. screen quality adapts while preserving voice;
7. rooms with three to five peers are optimized;
8. larger rooms are admitted as best effort without an artificial cap.

The peer-relay milestones below extend screen distribution beyond the direct
source-upload envelope. They do not replace the direct small-room topology.

---

# M13 — Relay Capability Model and Selection

## Objective

Select useful screen-relay candidates from measured capabilities and current
network health.

## Inputs

```text
available upload
current outgoing bitrate
packet loss
RTT
jitter
connection stability
decoder capability
relay load
optional device hint
```

## Scope

- Capability and telemetry summaries
- Deterministic relay scoring policy
- Relay load accounting
- Leaf, candidate, selected-relay, and unavailable states
- Topology plan generation
- Signaling messages for topology instructions and relay assignments

A mobile or desktop label must not determine the result by itself.

## Validation

Use recorded and synthetic telemetry fixtures to prove that stable,
high-upload, low-loss peers outrank constrained or unstable peers, and that
relay load is distributed rather than concentrated without reason.

## Definition of done

The control plane can issue validated relay assignments from a reproducible
policy without receiving, inspecting, or forwarding media.

---

# M14 — Shallow Peer-Relay Screen Overlay

## Objective

Redistribute screen media through selected peers when direct source fan-out is
constrained.

## Topology rule

Prefer approximately one or two relay hops:

```text
              Source
           /    |    \
       Relay A  B  Relay C
        /  \         /  \
       D    E       F    G
```

Arbitrary relay chains are outside scope.

## Scope

- Direct-to-overlay transition
- Upstream and downstream screen-track lifecycle
- Relay fan-out limits based on measured upload and load
- Duplicate-path avoidance
- Loop prevention
- End-to-end topology diagnostics
- Return to direct delivery when appropriate

## Definition of done

A source serves a multi-peer room through a one- or two-hop peer overlay,
reducing source upload while every active viewer receives the screen. No media
passes through the signaling server.

---

# M15 — Self-Healing Screen Topology

## Objective

Recover automatically when a source path or relay peer becomes unavailable or
unstable.

## Scope

- Relay health detection
- Upstream-loss events
- Topology recalculation
- Replacement relay selection
- Downstream reconnection
- Bounded retry and backoff
- Stale-assignment cleanup
- Return from overlay to direct mode when conditions improve

Temporary freezing during reorganization is acceptable. Silent permanent loss
of the stream is not.

## Definition of done

When a selected relay disconnects, affected viewers receive a replacement
upstream assignment and resume playback without manual room re-entry. Unrelated
voice paths remain connected.

---

# M16 — Best-Effort Hardening and Diagnostics

## Objective

Turn the hybrid prototype into a reliable, observable best-effort product.

## Scope

- Reconnect and ICE-restart hardening
- Dead-peer and stale-topology cleanup
- Room expiration
- Rate and message-size limits
- Structured, privacy-preserving logs
- Long-session and churn testing
- Resource cleanup
- Quality and topology diagnostics
- Honest user-facing degradation states

## User-facing state

Prefer measured condition over room-size warnings:

```text
Connection quality degraded
This room is peer-to-peer.
Performance depends on participant connections.
```

Optional advanced diagnostics may expose:

```text
Connection: P2P direct or TURN
RTT / jitter / packet loss
Screen bitrate and resolution
Topology: direct or relay via peer
```

## Definition of done

Sessions survive repeated creation, churn, direct/overlay transitions, relay
failure, reconnection, and teardown without manual cleanup or corrupted room
state. Diagnostics describe actual connection quality and topology without
exposing private network details.

---

# Required Order

```text
Architecture migration gate
 ↓
M0  Signaling
 ↓
M1  Two-peer DataChannel
 ↓
M2  Direct cross-network connectivity
 ↓
M3  TURN fallback
 ↓
M4  Web-first cross-device validation
 ↓
M5  Two-peer voice
 ↓
M6  Direct screen-sharing pipeline
 ↓
M7  Receiver capabilities + telemetry
 ↓
M8  Adaptive screen quality
 ↓
M9  Voice priority under screen load
 ↓
M10 Multi-peer connection foundation
 ↓
M11 Direct voice mesh
 ↓
M12 Direct multi-peer screen distribution
 ↓
Small-room MVP gate
 ↓
M13 Relay selection
 ↓
M14 Shallow peer-relay overlay
 ↓
M15 Self-healing topology
 ↓
M16 Best-effort hardening
```

Do not skip directly to media, multi-peer rooms, adaptation, or peer relay.
Each gate must remain stable before the next major source of complexity begins.

---

# Architecture-Complete Target

Jupiter implements the hybrid architecture when:

1. voice remains a direct P2P mesh;
2. screen sharing defaults to direct distribution;
3. constrained sources can transition to a shallow peer-relay overlay;
4. relay candidates are selected from capabilities and live telemetry;
5. the topology self-heals after relay loss;
6. bitrate changes before resolution, with hysteresis during recovery;
7. voice remains prioritized under congestion;
8. TURN remains a connectivity fallback rather than the normal media path;
9. no artificial participant limit or platform-defined network role exists;
10. larger rooms are represented honestly as best-effort P2P communication.
