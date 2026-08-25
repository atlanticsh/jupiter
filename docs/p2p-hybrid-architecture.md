# P2P Hybrid Architecture for Voice and Screen Streaming

## Overview

The application is designed as a **peer-to-peer communication system** with no artificial participant limit and no dependency on media servers for normal operation.

The architecture separates media by its network characteristics:

- **Voice:** direct P2P connections between participants.
- **Screen streaming:** P2P distribution that can evolve from direct delivery to a peer-relay overlay when rooms grow.
- **Signaling:** a lightweight server is used only to help peers discover each other and negotiate connections.
- **Media transport:** remains between participants whenever direct connectivity is possible.

The system is intentionally **best effort**. Small rooms should be highly optimized, while larger rooms are supported without any promise of identical quality.

---

## Design Goals

1. Avoid media-server bandwidth costs.
2. Keep voice latency as low as possible.
3. Allow screen sharing without forcing the source peer to upload one full stream per participant forever.
4. Avoid artificial participant limits.
5. Adapt quality according to real network conditions.
6. Allow the topology to reorganize automatically as peers join, leave, or become unstable.
7. Work initially as a browser-based application on desktop, mobile, and tablet.
8. Keep the architecture suitable for small private groups, friends, and small teams.

---

# 1. Voice Architecture — Direct P2P

Voice uses a direct peer-to-peer mesh.

For a room with four participants:

```text
A ───── B
│ ╲   ╱ │
│  ╲ ╱  │
│  ╱ ╲  │
│ ╱   ╲ │
C ───── D
```

Each participant maintains direct audio connections with the others.

For `N` participants, each peer maintains up to:

```text
N - 1
```

voice connections.

## Why direct P2P works well for voice

Voice has a very small bitrate compared with video.

A typical Opus stream might use roughly:

```text
32–64 Kbps
```

Even with ten participants, the bandwidth remains relatively modest compared with screen sharing.

Example with 10 participants and 32 Kbps Opus:

```text
9 outgoing audio streams × 32 Kbps
≈ 288 Kbps upload

9 incoming audio streams × 32 Kbps
≈ 288 Kbps download
```

This makes direct P2P a reasonable default for voice without requiring an SFU.

## Voice priorities

Voice should have higher priority than video.

If the network becomes congested:

```text
1. Preserve voice
2. Preserve signaling/control traffic
3. Reduce screen-share bitrate
4. Reduce screen-share resolution
5. Reduce screen-share FPS if necessary
```

A degraded video stream is acceptable.

Broken conversation is not.

---

# 2. Screen Streaming — P2P Hybrid Distribution

Screen sharing has a very different bandwidth profile.

With a direct mesh, one streamer sending a 2 Mbps stream to nine viewers would need:

```text
9 × 2 Mbps = 18 Mbps upload
```

That can work on good fiber connections, but becomes increasingly fragile as the room grows.

The proposed architecture therefore supports two distribution modes.

---

## Mode A — Direct P2P

For small rooms, the source sends the stream directly to every viewer.

```text
        B
        ↑
        │
C ←──── A ────→ D
        │
        ↓
        E
```

Advantages:

- simple;
- minimal latency;
- no relay dependency;
- easy reconnection;
- ideal for small rooms.

This should be the default topology while the source has sufficient upload capacity.

---

## Mode B — Peer Relay Overlay

For larger rooms or when the source upload becomes constrained, selected peers can redistribute the stream.

```text
              Source
          ┌─────┼─────┐
          ▼     ▼     ▼
         P1    P2    P3
        /  \         / \
       P4  P5       P6  P7
```

Instead of the source uploading one copy per participant, part of the upload responsibility is distributed across capable peers.

Example:

```text
Screen stream = 1.5 Mbps
10 participants
```

Direct source upload:

```text
9 × 1.5 Mbps
= 13.5 Mbps
```

Possible relay topology:

```text
             Source
            /  |  \
           A   B   C
          / \ / \ / \
         D  E F  G H  I
```

Source upload:

```text
3 × 1.5 Mbps
= 4.5 Mbps
```

Relay peers upload additional copies for downstream viewers.

---

# 3. Relay Selection

Not every peer should become a relay.

A mobile device on unstable Wi-Fi should generally remain a leaf.

A desktop connected by fiber may be a strong relay candidate.

Possible metrics:

```text
PeerCapabilities {
    availableUpload
    currentOutgoingBitrate
    packetLoss
    rtt
    jitter
    connectionStability
    deviceType
    decoderCapability
    relayLoad
}
```

Example:

| Peer | Upload | Packet loss | RTT | Preferred role |
|---|---:|---:|---:|---|
| Desktop / fiber | 150 Mbps | 0.1% | 10 ms | Relay |
| Laptop / Wi-Fi | 40 Mbps | 0.5% | 25 ms | Relay candidate |
| Tablet / Wi-Fi | 15 Mbps | 1% | 35 ms | Leaf / fallback relay |
| Phone / mobile | 5 Mbps | 2% | 65 ms | Leaf |
| Unstable Wi-Fi | 2 Mbps | 4% | 100 ms | Leaf |

The topology should prefer:

- high available upload;
- low packet loss;
- low jitter;
- stable connection;
- low current relay load.

---

# 4. Keep the Overlay Shallow

The overlay should not become an arbitrary multi-hop network.

Bad:

```text
A → B → C → D → E → F
```

Every extra hop introduces:

- additional latency;
- additional jitter;
- additional failure points;
- buffering;
- retransmission complexity;
- dependency on intermediary peers.

The preferred topology is shallow:

```text
              Source
           /    |    \
          A     B     C
        /  \         / \
       D    E       F    G
```

A practical target is approximately:

```text
1–2 relay hops
```

whenever possible.

---

# 5. Self-Healing Topology

Peers can disconnect at any moment.

Suppose:

```text
Source
  ↓
  B
 / \
D   E
```

If `B` disconnects, `D` and `E` lose their stream path.

The network should detect this and reorganize:

```text
B disconnected
      ↓
Topology recalculation
      ↓
Select replacement upstream
      ↓
Reconnect D and E
```

Possible result:

```text
Source
  ├── D
  │    └── E
  └── C
```

Temporary freezing during reorganization is acceptable.

The system is best effort rather than an SLA-backed media service.

---

# 6. Adaptive Video Quality

The sender may capture a screen at one resolution while transmitting at another.

Example:

```text
Desktop capture
1920×1080
    ↓
Scale
1280×720
    ↓
Encode
~1.5 Mbps
    ↓
P2P transport
```

Capture resolution and network transmission resolution are independent.

## Example quality ladder

| Network condition | Resolution | FPS | Approx. bitrate |
|---|---:|---:|---:|
| Excellent | 1080p | 30 | 3–5 Mbps |
| Good | 1080p | 30 | 2–3 Mbps |
| Medium | 720p | 30 | 1–2 Mbps |
| Poor | 720p | 24–30 | 700 Kbps–1 Mbps |
| Very poor | 480p/540p | 24 | 400–700 Kbps |

These values are starting points, not strict rules.

Codec, content complexity, device capability, and network behavior affect the required bitrate.

---

# 7. Bitrate Before Resolution

Bitrate should change more frequently than resolution.

Example:

```text
2.5 Mbps
↓
2.1 Mbps
↓
1.7 Mbps
↓
1.9 Mbps
```

Resolution should only change after network degradation persists:

```text
1080p
↓
720p
```

The system should also avoid immediately returning to 1080p after a brief recovery.

Use hysteresis:

```text
Network degrades
→ reduce bitrate quickly

Network remains bad
→ reduce resolution

Network improves
→ increase bitrate slowly

Network remains good for sustained period
→ increase resolution
```

This prevents:

```text
1080p → 720p → 1080p → 720p
```

from happening constantly.

---

# 8. Receiver-Aware Quality Selection

The sender should not rely only on labels such as:

```text
mobile
tablet
desktop
```

Instead, the receiver can expose useful characteristics such as:

```ts
{
  viewport: {
    width: 1024,
    height: 1366,
    devicePixelRatio: 2
  },

  capabilities: {
    codecs: ["av1", "vp9", "h264"]
  },

  preferences: {
    dataSaver: false
  }
}
```

The initial stream profile can be selected using:

```text
display requirements
+
decoder capabilities
+
user preferences
+
initial network estimate
```

After the connection begins, real WebRTC network telemetry should drive adaptation.

---

# 9. Network Telemetry

Useful real-time metrics include:

```text
RTT
packet loss
jitter
available outgoing bitrate
actual bitrate
frames dropped
frames encoded
decode performance
connection state
```

The quality controller can use those metrics to determine when to:

- lower bitrate;
- lower resolution;
- lower FPS;
- change relay topology;
- stop assigning a peer as relay.

---

# 10. Web-First Implementation

The initial implementation is browser-based.

Relevant APIs:

```text
getDisplayMedia()
RTCPeerConnection
RTCRtpSender
RTCRtpReceiver
RTCDataChannel
getStats()
```

Conceptual pipeline:

```text
getDisplayMedia()
      ↓
MediaStreamTrack
      ↓
scale / encode
      ↓
RTCPeerConnection
      ↓
P2P network
      ↓
receiver
      ↓
video element
```

WebRTC provides much of the low-level machinery required for:

- NAT traversal;
- congestion control;
- RTP transport;
- encryption;
- packet recovery;
- jitter handling;
- codec negotiation.

The application should build policy on top of WebRTC rather than reimplement these mechanisms from scratch.

---

# 11. Signaling

A lightweight signaling server is still useful.

Its job is not to transport media.

It only coordinates information such as:

```text
room creation
peer discovery
SDP exchange
ICE candidates
peer presence
topology instructions
relay assignments
reconnection events
```

Conceptually:

```text
                  Signaling
                     Server
                  /    |    \
                 /     |     \
                A      B      C

Media:

A ═════════ B
╲          ╱
 ╲        ╱
    C
```

The signaling traffic is tiny compared with media traffic.

---

# 12. STUN and TURN

Direct WebRTC connections can fail because of:

- CGNAT;
- symmetric NAT;
- firewalls;
- restrictive networks.

STUN assists peers in discovering reachable network addresses.

TURN acts as a relay when direct connectivity is impossible.

```text
Preferred:

A ═════════════ B
      P2P


Fallback:

A → TURN → B
```

TURN breaks the zero-media-server-bandwidth property for that connection because media now passes through infrastructure controlled by the application.

For a zero-budget project, TURN can therefore remain a fallback rather than the primary architecture.

---

# 13. Participant Count

There is no artificial participant limit.

The software should not encode rules such as:

```text
maximumParticipants = 5
```

Instead:

```text
2 peers
→ usually excellent

3–5 peers
→ optimized target

6+ peers
→ supported, best effort

10+
→ depends strongly on topology and participant networks
```

The meaningful constraint is not the number itself.

It is:

```text
available bandwidth
+
peer topology
+
device performance
+
network stability
```

A room with twelve fiber-connected desktops may perform better than a room with four participants on unstable mobile networks.

---

# 14. User-Facing Philosophy

The application should avoid claiming guaranteed quality for large rooms.

If degradation occurs, the UI can expose the actual condition instead of an arbitrary room-size warning.

Example:

```text
Connection quality degraded

This room is peer-to-peer.
Performance depends on participant connections.
```

Optional advanced diagnostics:

```text
Connection: P2P Direct
Latency: 32 ms
Jitter: 5 ms
Packet loss: 0.3%
Stream: 1.8 Mbps
Resolution: 720p
Topology: Relay via Peer B
```

---

# 15. Architecture Summary

```text
                         SIGNALING SERVER
                       peer discovery only
                              │
              ┌───────────────┼───────────────┐
              │               │               │
              ▼               ▼               ▼
           Peer A          Peer B          Peer C
              │               │               │
              │               │               │
              └──── Direct P2P Voice Mesh ────┘


SCREEN SHARE

Small room:

              Source
          ┌────┼────┐
          ▼    ▼    ▼
         P1   P2   P3


Larger / constrained room:

                   Source
                /    |    \
               P1    P2    P3
              /  \         / \
             P4  P5       P6  P7
```

---

# Core Principle

The architecture deliberately separates the two media problems:

```text
VOICE
→ Direct P2P mesh
→ low bitrate
→ latency-sensitive


SCREEN SHARE
→ Direct P2P when practical
→ peer-relay overlay when useful
→ bandwidth-sensitive
→ adaptive quality
```

The objective is not to reproduce Discord infrastructure without servers.

The objective is to create a **peer-owned communication network** where the endpoints provide the media transport capacity themselves, while the application coordinates discovery, quality adaptation, and topology.

Small rooms receive the strongest optimization.

Larger rooms remain possible without an artificial hard limit, but operate as **best-effort P2P communication**.
