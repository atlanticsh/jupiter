# Jupiter — Milestones

## Objective

Build Jupiter incrementally as a **client-to-client P2P system**.

The protocol must remain platform-agnostic.

The initial test order is:

```text
Desktop ↔ Desktop / Laptop
        ↓
Desktop ↔ Android
        ↓
Audio
        ↓
Video
```

This test order does not define the architecture.

The architecture is always:

```text
Client A  <────── P2P ──────>  Client B
```

---

# M0 — Control Plane / Signaling

## Objective

Allow two generic clients to discover each other through a room.

## Scope

- Cloudflare Worker
- Hono
- Durable Objects
- WebSocket
- Create room
- Join room
- Generate `roomId`
- Assign ephemeral `peerId`
- Track connected peers
- Peer joined/left events
- Route signaling messages
- Room capacity enforcement

## Does not include

- `RTCPeerConnection`
- DataChannel
- STUN
- TURN
- Audio
- Video
- Accounts
- Persistent database

## Validation target

```text
Client A
   │
   │ WebSocket
   ▼
Cloudflare
   ▲
   │ WebSocket
   │
Client B
```

Both clients must:

1. Join the same room
2. Receive distinct peer IDs
3. Detect each other
4. Exchange signaling messages through the server
5. Handle clean disconnects

## Definition of done

Two generic clients can enter the same room and exchange validated signaling payloads.

---

# M1 — WebRTC P2P DataChannel

## Objective

Establish a direct WebRTC connection between two clients.

## Scope

- `RTCPeerConnection`
- SDP offer
- SDP answer
- ICE candidate exchange
- WebRTC DataChannel
- Connection-state handling
- Bidirectional data messages

## Primary test

First test:

```text
Desktop A  ═══ WebRTC DataChannel ═══  Desktop B
```

or:

```text
Desktop  ═══ WebRTC DataChannel ═══  Laptop
```

## Validation

```text
Client A                         Client B
   │                                │
   │──── signaling via Worker ──────│
   │                                │
   │══════ WebRTC DataChannel ══════│
   │                                │
   │──────── "ping" ───────────────>│
   │<──────── "pong" ───────────────│
```

## Definition of done

- DataChannel reaches `open`
- `ping`/`pong` works bidirectionally
- Messages do not pass through the Worker after P2P is established
- Disconnect state is detected correctly

---

# M2 — Cross-Network Connectivity

## Objective

Make the P2P connection work outside a single LAN.

## Scope

- ICE gathering
- STUN
- Public candidate discovery
- Candidate pair selection
- Connection timeout
- Retry behavior
- Basic diagnostics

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

## Definition of done

Two clients on different networks can establish a WebRTC DataChannel when direct connectivity is possible.

---

# M3 — TURN Fallback

## Objective

Handle cases where direct P2P cannot be established.

## Scope

- TURN credentials/configuration
- Relay candidates
- Detect direct vs relay path
- Relay fallback
- Failure states
- Reconnect/retry policy

## Suggested states

```text
connecting
connected-direct
connected-relay
reconnecting
disconnected
failed
```

## Definition of done

Jupiter:

1. Prefers direct P2P
2. Uses TURN only when required
3. Reports whether the active path is direct or relayed
4. Fails predictably when no candidate pair succeeds

---

# M4 — Android Client Connectivity

## Objective

Prove that the protocol is truly client-to-client and not desktop-specific.

## Scope

- Android signaling client
- Android WebRTC peer
- DataChannel support
- Same signaling protocol
- Same room model
- Same peer semantics

## Test

```text
Desktop  ═══ WebRTC DataChannel ═══  Android
```

## Important rule

Do not create a separate signaling protocol for Android.

Platform-specific implementation is allowed.

Protocol-specific behavior is not.

## Definition of done

Desktop and Android can establish the same P2P DataChannel session using the same server protocol.

---

# M5 — Audio

## Objective

Add realtime audio between two clients.

## Scope

- Audio capture
- WebRTC audio track
- Audio receive path
- Playback
- Mute/unmute
- Audio state
- Basic quality metrics

## Initial codec

Prefer:

```text
Opus
```

## Test order

1. Desktop → Desktop
2. Desktop → Android
3. Bidirectional audio if desired

## Metrics

- packet loss
- jitter
- RTT
- audio level
- interruptions

## Definition of done

One client can send stable realtime audio to another over the existing P2P session.

---

# M6 — Video Pipeline

## Objective

Add realtime video without yet optimizing for the final target.

## Scope

- Screen/window capture
- Video track
- Encoder
- Decoder
- Renderer
- Resolution control
- FPS control
- Video stats

## Initial target

Start with:

```text
1280 × 720
30 FPS
```

The goal is pipeline correctness, not peak performance.

## Pipeline

```text
Capture
   ↓
Encode
   ↓
WebRTC
   ↓
Decode
   ↓
Render
```

## Test order

1. Desktop → Desktop
2. Desktop → Android

## Definition of done

A receiving client can continuously display the sender's shared screen/video.

---

# M7 — 720p60

## Objective

Reach the intended MVP quality target.

## Target

```text
1280 × 720
60 FPS
```

## Scope

- Hardware encoding when available
- Hardware decoding when available
- Frame pacing
- Bitrate tuning
- Congestion control
- Packet-loss behavior
- Dropped-frame tracking
- Codec negotiation
- Latency measurements

## Important metrics

- FPS sent
- FPS received
- bitrate
- RTT
- jitter
- packet loss
- frames dropped
- encode time
- decode time
- actual resolution

## Definition of done

Under suitable network conditions, a two-client session sustains approximately 720p60 without severe instability.

---

# M8 — A/V Synchronization

## Objective

Make combined audio/video suitable for watching content.

## Scope

- Audio/video timestamps
- Synchronization
- Drift detection
- Drift correction
- Buffer management
- Resynchronization
- Playback continuity

## Definition of done

Audio and video remain perceptually synchronized throughout a long session.

---

# M9 — Generic Peer Capabilities

## Objective

Avoid hardcoding media behavior into platform identity.

## Scope

Introduce an optional peer capability model.

Example:

```ts
type PeerCapabilities = {
  canSendData: boolean
  canReceiveData: boolean
  canSendAudio: boolean
  canReceiveAudio: boolean
  canSendVideo: boolean
  canReceiveVideo: boolean
}
```

## Important rule

Do not infer capability exclusively from platform.

Examples:

```text
Desktop receive-only
Android receive-only
Desktop send + receive
Android send + receive
```

should all remain possible.

## Definition of done

Media behavior is negotiated based on capabilities rather than platform assumptions.

---

# M10 — Up to 5 Peers

## Objective

Expand from two peers to a small private room.

## Scope

- Maximum 5 peers
- Multiple peer connections
- Join during active session
- Leave during active session
- Per-peer connection state
- Per-peer stats
- Capacity enforcement

## Architecture

```text
             Peer A
          /    |    \
         /     |     \
     Peer B  Peer C  Peer D
                  \
                  Peer E
```

## Does not include

- SFU
- large-scale broadcasting
- peer-assisted distribution
- server-side transcoding

## Definition of done

Up to 5 peers can remain connected without breaking room state or signaling.

---

# M11 — Hardening

## Objective

Turn the prototype into a reliable MVP.

## Scope

- Reconnect
- Timeouts
- Dead-peer cleanup
- Room expiration
- Rate limiting
- Message-size limits
- Structured logs
- Graceful shutdown
- Error handling
- Long-session testing
- Resource cleanup

## Definition of done

Sessions can be repeatedly created, used, disconnected, and recreated without manual cleanup or corrupted room state.

---

# Required Order

```text
M0  Signaling
 ↓
M1  P2P DataChannel
 ↓
M2  Cross-network connectivity
 ↓
M3  TURN fallback
 ↓
M4  Android connectivity
 ↓
M5  Audio
 ↓
M6  Video pipeline
 ↓
M7  720p60
 ↓
M8  A/V synchronization
 ↓
M9  Peer capabilities
 ↓
M10 Up to 5 peers
 ↓
M11 Hardening
```

Do not skip directly to video.

Do not add multiple major sources of complexity in the same milestone.

---

# First Real Test

The first important end-to-end test is:

```text
Desktop
   │
   │ signaling via Cloudflare
   │
Laptop
   │
   ▼

Desktop ═══ WebRTC DataChannel ═══ Laptop

ping  ───────────────────────────>
      <────────────────────── pong
```

Once this works reliably across different networks:

```text
Desktop ═══ WebRTC DataChannel ═══ Android
```

must work using the same protocol.

---

# MVP Definition

Jupiter reaches MVP when:

1. A client creates a room.
2. Another client joins using a link or code.
3. Both clients discover each other.
4. WebRTC P2P is established.
5. Direct connectivity is preferred.
6. TURN works as fallback.
7. Desktop and Android use the same protocol.
8. Audio works.
9. Video works.
10. The system reaches approximately 720p60 under suitable conditions.
11. Audio and video remain synchronized.
12. Up to 5 peers can participate without an SFU.

---

# Scope Rule

The architecture is:

```text
Client ↔ Client
```

Never:

```text
Desktop-only sender ↔ Android-only receiver
```

Desktop ↔ Android is a required platform combination.

It is not the definition of Jupiter.
