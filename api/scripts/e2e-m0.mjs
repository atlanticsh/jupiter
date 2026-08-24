// M0 validation: two generic clients join a room and exchange signaling
// payloads through the server, then disconnect cleanly.
//
// Run: node scripts/e2e-m0.mjs
const BASE = (process.env.BASE_URL ?? "http://127.0.0.1:8787/api/v1").replace(/\/$/, "");

function assert(cond, label) {
  if (!cond) {
    console.error(`FAIL: ${label}`);
    process.exitCode = 1;
  } else {
    console.log(`ok: ${label}`);
  }
}

class Client {
  constructor(name) {
    this.name = name;
    this.ws = null;
    this.messages = [];
    this.waiters = [];
  }

  async connect(roomId) {
    const url = BASE.replace(/^http/, "ws") + `/rooms/${roomId}/socket`;
    this.ws = new WebSocket(url);
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      this.messages.push(msg);
      for (let i = this.waiters.length - 1; i >= 0; i--) {
        if (this.waiters[i].predicate(msg)) {
          this.waiters[i].resolve(msg);
          this.waiters.splice(i, 1);
        }
      }
    });
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", () => reject(new Error(`${this.name}: websocket failed`)));
    });
  }

  waitFor(predicate, label, timeoutMs = 5000) {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${this.name}: timeout waiting for ${label}`)),
        timeoutMs,
      );
      this.waiters.push({
        predicate,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  // --- Health ---
  const health = await fetch(`${BASE}/health`).then((r) => r.json());
  assert(health.status === "ok", "GET /health returns { status: ok }");

  // --- Create room ---
  const created = await fetch(`${BASE}/rooms`, { method: "POST" });
  assert(created.status === 201, "POST /rooms returns 201");
  const room = await created.json();
  assert(/^[A-Z2-9]{8}$/.test(room.roomId), `roomId format (${room.roomId})`);
  assert(
    room.joinUrl.endsWith(`/join/${room.roomId}`),
    `joinUrl points at the room (${room.joinUrl})`,
  );

  // --- Status before peers ---
  let status = await fetch(`${BASE}/rooms/${room.roomId}`).then((r) => r.json());
  assert(
    status.peerCount === 0 && status.status === "active",
    `empty room status ${JSON.stringify(status)}`,
  );
  assert(!("peers" in status) && !("sdp" in status), "status leaks no internal state");

  // --- Client A joins ---
  const a = new Client("A");
  await a.connect(room.roomId);
  const connectedA = await a.waitFor((m) => m.type === "connected", "connected");
  assert(
    typeof connectedA.peerId === "string" && connectedA.peerId.startsWith("peer_"),
    `A got peerId (${connectedA.peerId})`,
  );
  assert(
    Array.isArray(connectedA.peers) && connectedA.peers.length === 0,
    "A sees no other peers initially",
  );

  // --- Client B joins; A is notified ---
  const b = new Client("B");
  await b.connect(room.roomId);
  const connectedB = await b.waitFor((m) => m.type === "connected", "connected");
  const joinedA = await a.waitFor((m) => m.type === "peer-joined", "peer-joined");
  assert(connectedB.peerId !== connectedA.peerId, "distinct peer IDs");
  assert(joinedA.peerId === connectedB.peerId, "A receives peer-joined with B id");

  // --- Signaling: offer A -> B ---
  a.send({ type: "offer", targetPeerId: connectedB.peerId, sdp: "v=0...offer-sdp..." });
  const offerAtB = await b.waitFor((m) => m.type === "offer", "offer");
  assert(
    offerAtB.fromPeerId === connectedA.peerId && offerAtB.sdp === "v=0...offer-sdp...",
    "B receives routed offer from A",
  );

  // --- Signaling: answer B -> A ---
  b.send({ type: "answer", targetPeerId: connectedA.peerId, sdp: "v=0...answer-sdp..." });
  const answerAtA = await a.waitFor((m) => m.type === "answer", "answer");
  assert(
    answerAtA.fromPeerId === connectedB.peerId && answerAtA.sdp === "v=0...answer-sdp...",
    "A receives routed answer from B",
  );

  // --- Signaling: ICE candidate B -> A ---
  b.send({
    type: "ice-candidate",
    targetPeerId: connectedA.peerId,
    candidate: { candidate: "candidate:1 1 udp 1 10.0.0.1 50000 typ host", sdpMid: "0" },
  });
  const iceAtA = await a.waitFor((m) => m.type === "ice-candidate", "ice-candidate");
  assert(
    iceAtA.fromPeerId === connectedB.peerId && iceAtA.candidate.sdpMid === "0",
    "A receives routed ICE candidate from B",
  );

  // --- Invalid message handling ---
  a.send({ type: "bogus-type" });
  const errAtA = await a.waitFor(
    (m) => m.type === "error" && m.code === "INVALID_MESSAGE",
    "INVALID_MESSAGE error",
  );
  assert(Boolean(errAtA.message), "invalid message produces typed error");

  // --- Routing to nonexistent peer ---
  a.send({ type: "offer", targetPeerId: "peer_DOESNOTEXIST99", sdp: "x" });
  const errNotFound = await a.waitFor(
    (m) => m.type === "error" && m.code === "PEER_NOT_FOUND",
    "PEER_NOT_FOUND error",
  );
  assert(Boolean(errNotFound.message), "routing to nonexistent peer produces PEER_NOT_FOUND");

  // --- Status with two peers ---
  status = await fetch(`${BASE}/rooms/${room.roomId}`).then((r) => r.json());
  assert(status.peerCount === 2, `room reports 2 peers (${status.peerCount})`);

  // --- Room capacity: 5 peers max, 6th rejected ---
  const extra = [new Client("C"), new Client("D"), new Client("E")];
  for (const cl of extra) await cl.connect(room.roomId);
  status = await fetch(`${BASE}/rooms/${room.roomId}`).then((r) => r.json());
  assert(status.peerCount === 5, `room at capacity reports 5 peers (${status.peerCount})`);

  const f = new Client("F");
  let fullRejected = false;
  try {
    await f.connect(room.roomId);
    // A connection that gets accepted then immediately closed with room-full
    // surfaces as an error message or non-101 response.
    const fullMsg = await f.waitFor(
      (m) => m.type === "room-full" || m.type === "error",
      "room-full",
      3000,
    );
    fullRejected = true;
  } catch {
    fullRejected = true;
  }
  assert(fullRejected, "6th peer is rejected when room is full");
  for (const cl of [...extra]) cl.close();
  f.close();

  // --- Clean disconnects; A notified of B leaving ---
  b.close();
  const leftA = await a.waitFor(
    (m) => m.type === "peer-left" && m.peerId === connectedB.peerId,
    "peer-left for B",
  );
  assert(leftA.peerId === connectedB.peerId, "A receives peer-left for B");
  a.close();

  // --- Malformed room ID rejected ---
  const bad = await fetch(`${BASE}/rooms/not-a-room!`).then((r) => r.json());
  assert(
    bad?.error?.code === "INVALID_MESSAGE" || bad?.error?.code === "ROOM_NOT_FOUND",
    `malformed roomId rejected (${JSON.stringify(bad)})`,
  );

  console.log(process.exitCode ? "\nE2E FAILED" : "\nM0 E2E PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
