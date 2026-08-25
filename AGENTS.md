# AGENTS.md — Jupiter

## Project Overview

**Jupiter** is a lightweight peer-to-peer realtime communication application.

The system is architected as a **client-to-client P2P system**.

For voice topology, screen distribution, participant scaling, relay selection,
or media quality policy, read `docs/p2p-hybrid-architecture.md` and follow
`MILESTONES.md` in order.

Platforms do not define networking roles.

A supported client should be able to establish a session with any other supported client without requiring the protocol or control plane to know whether that client is running on desktop, laptop, Android, or another future platform.

The initial validation sequence is:

1. Desktop ↔ Desktop / Laptop
2. Desktop ↔ Android
3. Audio between two clients
4. Direct screen sharing between two clients
5. Receiver-aware adaptive screen quality
6. Direct multi-peer voice and screen distribution
7. Shallow peer-relay screen distribution
8. Self-healing topology

The current implementation focus is the **Cloudflare control plane and signaling layer**.

---

# Core Principle

Jupiter must preserve this model:

```text
Client A  <────── WebRTC P2P ──────>  Client B
```

Not:

```text
Desktop Host  ─────>  Android Viewer
```

Platform and session behavior are separate concepts.

A client may have capabilities such as:

```text
Client
├── platform
│   ├── linux
│   ├── windows
│   ├── android
│   └── future platforms
│
├── capabilities
│   ├── can_send_data
│   ├── can_receive_data
│   ├── can_send_audio
│   ├── can_receive_audio
│   ├── can_send_video
│   └── can_receive_video
│
└── session state
    ├── connecting
    ├── connected
    ├── reconnecting
    └── disconnected
```

Do not encode platform assumptions into the signaling protocol.

Do not assume that one platform is always the sender and another is always the receiver.

---

# Architecture

Jupiter separates the system into two planes.

## Control Plane

Handled by Cloudflare.

Responsibilities:

- Create rooms
- Join rooms
- Maintain ephemeral room state
- Track connected peers
- Exchange WebRTC signaling messages
- Exchange ICE candidates
- Coordinate topology instructions and relay assignments
- Handle peer connection and disconnection events
- Generate secure room identifiers

Expected stack:

- **Cloudflare Workers**
- **Hono**
- **Durable Objects**
- **WebSocket**
- **Zod**

The control plane must remain platform-agnostic.

It must treat all connected clients as peers.

Do not route media through the Worker.

---

## Data Plane

Handled directly between clients.

Responsibilities:

- DataChannel traffic
- Audio
- Video
- WebRTC media transport
- SRTP
- Codec negotiation
- Congestion control
- Jitter handling
- Bitrate adaptation

Initial topology:

```text
Client A ═════════════ Client B
            P2P
```

Example small-room topology (not a participant limit):

```text
             Peer A
          /    |    \
         /     |     \
     Peer B  Peer C  Peer D
                  \
                  Peer E
```

For the MVP, a peer may maintain one `RTCPeerConnection` per remote peer where necessary.

Do not introduce an SFU unless explicitly requested.

---

# Current Scope

The current development target is the Jupiter Cloudflare API.

Implement only what is required to support:

1. Creating a room
2. Joining a room
3. Establishing WebSocket signaling
4. Exchanging WebRTC offers
5. Exchanging WebRTC answers
6. Exchanging ICE candidates
7. Tracking peers in a room
8. Removing disconnected peers
9. Admitting peers without a product-level participant cap
10. Closing or expiring abandoned rooms

The first technical success criterion is:

```text
Client A
   │
   │ signaling
   │
Client B

      ↓

Client A ═══ WebRTC DataChannel ═══ Client B
```

The first target is **peer connectivity**, not media.

---

# API Stack

Use:

- TypeScript
- Hono
- Cloudflare Workers
- Durable Objects
- WebSockets
- Zod

Prefer native Cloudflare APIs over unnecessary dependencies.

Avoid introducing:

- Express
- Node-specific server frameworks
- heavyweight ORMs
- Redis
- PostgreSQL
- D1 unless persistent data becomes necessary
- authentication providers
- background job systems
- message brokers

The MVP room state is ephemeral and should live primarily in Durable Objects.

---

# Suggested Project Structure

```text
src/
├── index.ts
├── env.ts
│
├── routes/
│   ├── health.ts
│   └── rooms.ts
│
├── durable/
│   └── room.ts
│
├── schemas/
│   ├── room.ts
│   └── signaling.ts
│
├── domain/
│   ├── room.ts
│   └── peer.ts
│
├── lib/
│   ├── ids.ts
│   ├── responses.ts
│   └── errors.ts
│
└── types/
    └── bindings.ts
```

Keep abstractions proportional to the project.

Do not create layers merely because they are common in enterprise architectures.

---

# HTTP API

## Health

```http
GET /health
```

Example:

```json
{
  "status": "ok"
}
```

---

## Create Room

```http
POST /rooms
```

Expected behavior:

- Generate a cryptographically secure room ID
- Initialize the room Durable Object
- Return room/join information
- Avoid assumptions about platform or media role

Example:

```json
{
  "roomId": "7FK2XP9Q",
  "joinUrl": "https://jupiter.example/join/7FK2XP9Q"
}
```

Do not use sequential room IDs.

Do not expose Durable Object IDs to clients.

---

## Room Status

```http
GET /rooms/:roomId
```

Example:

```json
{
  "roomId": "7FK2XP9Q",
  "status": "active",
  "peerCount": 2
}
```

Do not expose:

- SDP
- ICE candidates
- IP addresses
- internal Durable Object state
- WebSocket metadata
- internal tokens

---

## Signaling WebSocket

Preferred route:

```http
GET /rooms/:roomId/socket
```

Upgrade the request to WebSocket.

The Durable Object should own:

- room state
- active WebSockets
- peer membership
- signaling routing

---

# Signaling Protocol

All WebSocket messages must use explicit typed messages.

Never pass arbitrary unvalidated JSON directly into signaling logic.

Prefer a discriminated union.

Example:

```ts
type SignalMessage =
  | {
      type: 'offer'
      targetPeerId: string
      sdp: string
    }
  | {
      type: 'answer'
      targetPeerId: string
      sdp: string
    }
  | {
      type: 'ice-candidate'
      targetPeerId: string
      candidate: RTCIceCandidateInit
    }
  | {
      type: 'peer-ready'
    }
  | {
      type: 'leave'
    }
```

Server-generated messages may include:

```ts
type ServerMessage =
  | {
      type: 'connected'
      peerId: string
    }
  | {
      type: 'peer-joined'
      peerId: string
    }
  | {
      type: 'peer-left'
      peerId: string
    }
  | {
      type: 'room-closed'
    }
  | {
      type: 'error'
      code: string
      message: string
    }
```

Do not include `desktop`, `android`, `host`, or `viewer` as required signaling roles.

If client capabilities are exchanged later, treat them as optional negotiated metadata.

---

# Peer Identity

For the MVP, accounts are not required.

Each signaling connection receives an ephemeral `peerId`.

Example:

```text
peer_01J8...
```

The peer ID must:

- be random or sufficiently unguessable
- not contain personally identifying information
- exist only for the lifetime of the session

A peer is a network participant, not a platform type.

---

# Room Identity

Room IDs should be:

- shareable
- random
- non-sequential
- case-insensitive if practical
- resistant to casual guessing

Examples:

```text
7FK2XP9Q
J4RM82KD
Q7Z4M2PX
```

Avoid user-facing UUIDs unless needed.

---

# Durable Object Responsibilities

A room maps to one Durable Object instance.

Conceptually:

```text
RoomDurableObject
├── roomId
├── createdAt
├── lastActivityAt
├── peers
│   ├── peer A
│   ├── peer B
│   └── ...
└── websocket sessions
```

The Durable Object is responsible for:

- accepting WebSocket connections
- assigning peer IDs
- routing signaling messages
- coordinating validated topology instructions and relay assignments
- broadcasting join/leave events
- cleaning up disconnected peers
- tracking room lifecycle
- rejecting signaling to nonexistent peers

The Durable Object must not:

- encode media
- decode media
- forward video frames
- forward audio frames
- process RTP
- store media
- inspect media content

---

# Room Lifecycle

Rooms are ephemeral.

Suggested lifecycle:

```text
room created
    ↓
first peer connects
    ↓
second peer connects
    ↓
session active
    ↓
peers disconnect
    ↓
short grace period
    ↓
room expires
```

Do not tie room ownership to a specific platform.

If ownership or host semantics are introduced later, model them as session metadata, not platform assumptions.

---

# WebRTC Responsibilities

The Cloudflare API performs signaling only.

The clients own WebRTC behavior.

The API may relay:

- SDP offer
- SDP answer
- ICE candidates

The API should not interpret SDP beyond reasonable validation and payload limits.

Do not implement custom media transport during the MVP.

---

# Connection Strategy

Expected strategy:

```text
1. Create/join room
2. Establish signaling WebSocket
3. Exchange SDP
4. Exchange ICE candidates
5. Attempt direct P2P
6. Use STUN for NAT discovery
7. Use TURN only when direct connectivity fails
```

Connection state should eventually distinguish:

```text
connecting
connected-direct
connected-relay
reconnecting
disconnected
failed
```

The first networking milestone must use a WebRTC DataChannel before audio or video is introduced.

---

# Platform Strategy

Jupiter is platform-agnostic at the protocol level.

The protocol should support:

```text
Desktop ↔ Desktop
Desktop ↔ Laptop
Desktop ↔ Android
Android ↔ Android
Laptop ↔ Android
```

as long as both clients implement the required capabilities.

The initial test order is:

```text
1. Desktop ↔ Laptop/Desktop
2. Desktop ↔ Android
```

This is a testing sequence, not an architectural restriction.

---

# Native Core

A later Jupiter component may provide a Rust core shared across native platforms.

Expected responsibilities may include:

- session state
- signaling client
- peer lifecycle
- WebRTC integration
- connection metrics
- QoS state
- codec configuration
- reconnect behavior
- media synchronization

Platform-specific functionality should remain outside the portable core where appropriate.

Examples:

```text
Linux:
PipeWire
VA-API

Windows:
Windows Graphics Capture
Media Foundation

Android:
MediaCodec
Surface
AudioTrack
Kotlin / JNI
```

Do not force platform APIs into fake cross-platform abstractions.

Prefer narrow platform adapters.

---

# Capability Model

When media is introduced, think in terms of capabilities.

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

Capabilities must not be inferred solely from platform.

A desktop client may be receive-only.

An Android client may eventually send media.

The protocol should not prevent either case.

---

# Security Requirements

At minimum:

- HTTPS only
- WSS only
- encrypted WebRTC transport
- random room IDs
- random peer IDs
- strict schema validation
- message size limits
- rate limits and bounded control-plane work
- room expiration
- origin validation where appropriate
- no media persistence
- no SDP/ICE logging in production by default

Avoid logging complete:

- SDP payloads
- ICE candidates
- IP addresses
- tokens

---

# Validation

Use Zod schemas at external boundaries.

Validate:

- path parameters
- request bodies
- WebSocket messages
- Durable Object commands
- environment configuration where practical

Do not duplicate validation unnecessarily inside trusted internal code.

---

# Error Handling

Use stable machine-readable error codes.

Example:

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many signaling requests. Retry after the backoff period."
  }
}
```

Potential codes:

```text
ROOM_NOT_FOUND
ROOM_CLOSED
INVALID_MESSAGE
INVALID_PEER
PEER_NOT_FOUND
RATE_LIMITED
INTERNAL_ERROR
```

Do not leak implementation details.

---

# Observability

Keep observability lightweight.

Useful control-plane metrics:

- rooms created
- active rooms
- signaling connections
- peers per room
- WebSocket upgrade failures
- room creation failures

Useful client-side networking metrics later:

- ICE state
- selected candidate pair
- RTT
- direct vs relay
- packet loss
- bitrate
- jitter

Do not build a full analytics system for the MVP.

---

# Testing

Prioritize tests for:

- room creation
- peer join
- peer leave
- sixth-peer admission without a product-level room cap
- invalid signaling messages
- routing between peers
- nonexistent target peers
- room expiration
- malformed room IDs

Integration testing order:

```text
Desktop ↔ Desktop/Laptop
        ↓
Desktop ↔ Android
        ↓
Audio
        ↓
Video
```

Do not introduce media before DataChannel connectivity works across different networks.

---

# Code Style

Prefer:

- small modules
- explicit names
- discriminated unions
- pure functions where practical
- early returns
- typed errors
- narrow interfaces

Avoid:

- excessive inheritance
- generic repository patterns
- service classes with no meaningful abstraction
- dependency injection containers
- global mutable state
- deeply nested conditionals
- unnecessary wrapper functions

---

# Dependency Policy

Before adding a dependency, ask:

1. Does the platform already provide this?
2. Does it solve a meaningful problem?
3. Is it maintained?
4. Does it work correctly in Cloudflare Workers?
5. Is it larger or more complex than the problem requires?

Prefer fewer dependencies.

---

# Performance

The signaling server does not require premature micro-optimization.

Focus on:

- bounded room state
- message size limits
- efficient peer lookup
- avoiding excessive serialization
- avoiding unnecessary storage writes

Media performance belongs to the client/data plane.

---

# Hard Constraints

## 1. Client-to-client architecture

The protocol must not assume `Desktop → Android`.

It must model peers generically.

## 2. Media stays peer-to-peer

Never proxy normal media through Hono or Durable Objects.

## 3. First milestone is P2P data

Do not begin with audio or video.

## 4. No artificial participant limit

Optimize rooms with three to five peers. Admit larger rooms as best effort and
adapt behavior from measured bandwidth, topology, device performance, and
network stability rather than a fixed count.

## 5. No SFU in MVP

Do not introduce SFU infrastructure unless explicitly requested.

## 6. No accounts in MVP

Room links are sufficient for the current scope.

## 7. No unnecessary persistent database

Prefer ephemeral Durable Object state.

## 8. No custom codec

Use established codecs and native/hardware implementations.

## 9. No custom WebRTC replacement

WebRTC is the transport foundation for the MVP.

## 10. Keep the control plane cheap

Cloudflare infrastructure handles metadata and signaling, not bulk media.

---

# Non-Goals

Do not implement unless explicitly requested:

- public discovery
- social feed
- friend system
- user profiles
- subscriptions
- payments
- chat
- reactions
- recording
- cloud media storage
- moderation platform
- large-audience streaming
- SFU
- custom TURN
- custom STUN
- custom video codec
- custom congestion-control protocol

---

# Milestone Philosophy

The implementation order is strict:

```text
Signaling
    ↓
P2P DataChannel
    ↓
NAT/STUN/TURN reliability
    ↓
Two-peer voice
    ↓
Direct screen sharing
    ↓
Capabilities and WebRTC telemetry
    ↓
Adaptive screen quality with voice priority
    ↓
Multi-peer foundation
    ↓
Direct voice mesh and direct screen fan-out
    ↓
Relay selection and shallow peer-relay overlay
    ↓
Self-healing topology
```

Each stage should introduce one major new source of complexity.

If the previous stage is unstable, do not advance.

---

# First Validation Target

The first meaningful end-to-end test is:

```text
Desktop / Laptop A
        │
        │ Cloudflare signaling
        │
Desktop / Laptop B
        │
        ▼

Client A ═══ WebRTC DataChannel ═══ Client B

"ping"  ───────────────────────────>
        <──────────────────── "pong"
```

Only after this works reliably should one peer be replaced by Android.

---

# MVP Success Criteria

Jupiter reaches its intended MVP when:

1. A client creates a room.
2. Another client joins with a link/code.
3. Both clients discover each other.
4. They establish a WebRTC connection.
5. Direct P2P is preferred.
6. TURN works as fallback when required.
7. Audio works between two clients.
8. Direct screen sharing works between two clients.
9. Screen quality adapts from receiver capabilities and live WebRTC telemetry.
10. Voice remains prioritized when screen sharing consumes bandwidth.
11. The same protocol works across desktop and mobile/tablet browsers.
12. Three to five peers are optimized without an SFU.
13. Larger rooms are admitted as best effort without an artificial cap.

---

# Development Philosophy

Jupiter is a small systems project with a narrow purpose.

When implementing:

- prefer the smallest correct design
- keep peers generic
- separate platform from protocol
- measure before optimizing
- do not solve hypothetical scale
- do not add product features before transport works
- keep WebRTC state observable
- preserve the control-plane/data-plane boundary

The first important milestone is not video.

It is:

```text
Client A
   ║
   ║ WebRTC P2P
   ║
Client B
```

with reliable bidirectional data exchange.
