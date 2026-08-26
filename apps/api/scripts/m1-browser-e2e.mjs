// M1 validation with independent Chromium contexts and real WebRTC.
//
// Usage:
//   API_BASE=http://127.0.0.1:8787/api/v1 WEB_BASE=http://localhost:3100 \
//     node scripts/m1-browser-e2e.mjs [roomId]
// API_BASE and WEB_BASE are required so the test cannot silently mix deployments.
import { chromium } from "playwright";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const suppliedRoomId = args[0];
const apiBaseInput = args[1] ?? process.env.API_BASE;
const webBaseInput = args[2] ?? process.env.WEB_BASE;
if (!apiBaseInput || !webBaseInput) {
  throw new Error("M1 E2E requires explicit API_BASE and WEB_BASE values.");
}
const API_BASE = apiBaseInput.replace(/\/$/, "");
const WEB_BASE = webBaseInput.replace(/\/$/, "");

async function createRoom() {
  if (suppliedRoomId) return suppliedRoomId.toUpperCase();
  const response = await fetch(`${API_BASE}/rooms`, { method: "POST" });
  if (!response.ok) throw new Error(`room creation failed with HTTP ${response.status}`);
  const body = await response.json();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(body.roomId)) {
    throw new Error("room creation returned an invalid room ID");
  }
  return body.roomId;
}

async function mainText(page) {
  if (page.isClosed()) return "<page closed>";
  return page.evaluate(() => document.querySelector("main")?.innerText ?? "");
}

function stateLocator(page) {
  return page.locator("main dd").nth(0);
}

function remoteLocator(page) {
  return page.locator("main dd").nth(2);
}

async function waitForState(page, expected, timeout = 20_000) {
  await page.waitForFunction(
    ([selector, wanted]) => document.querySelectorAll(selector)[0]?.textContent?.trim() === wanted,
    ["main dd", expected],
    { timeout },
  );
}

async function joinRoom(page, sessionUrl) {
  await page.goto(sessionUrl, { waitUntil: "domcontentloaded" });
  const join = page.getByRole("button", { name: /Join room|Entrar na sala/i });
  await join.waitFor({ state: "visible" });

  // TanStack Start may paint SSR HTML just before hydration installs handlers.
  for (let attempt = 0; attempt < 10; attempt++) {
    await join.click().catch(() => {});
    await page.waitForTimeout(250);
    if ((await stateLocator(page).textContent())?.trim() !== "idle") return;
  }
  throw new Error("join button never reached a hydrated session state");
}

function expectedSocketUrl(roomId) {
  const url = new URL(`${API_BASE}/rooms/${roomId}/socket`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

function assertSignalingEndpoint(peer, roomId, label) {
  const expected = expectedSocketUrl(roomId);
  if (!peer.webSocketUrls.includes(expected)) {
    throw new Error(
      `${label}: browser signaling endpoint mismatch; expected ${expected}, observed ${peer.webSocketUrls.join(", ") || "none"}`,
    );
  }
}

async function waitForConnected(...pages) {
  await Promise.all(pages.map((page) => waitForState(page, "connected")));
}

async function assertState(page, expected, label) {
  const actual = (await stateLocator(page).textContent())?.trim();
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

async function assertRemoteCleared(page, label) {
  const remote = (await remoteLocator(page).textContent())?.trim();
  if (remote !== "—") throw new Error(`${label}: stale remote peer ${remote}`);
}

async function pingRoundTrip(page, label) {
  await page.getByRole("button", { name: /Send ping|Enviar ping/i }).click();
  await page.waitForFunction(
    (selector) => document.querySelectorAll(selector)[3]?.textContent?.trim() === "pong",
    "main dd",
    { timeout: 10_000 },
  );
  console.log(`${label}_PING_PONG_OK`);
}

const browser = await chromium.launch();
const contexts = new Set();
const peers = new Map();

async function newPeer(name) {
  const context = await browser.newContext({ locale: "en-US" });
  contexts.add(context);
  const page = await context.newPage();
  const webSocketUrls = [];
  page.on("websocket", (socket) => webSocketUrls.push(socket.url()));
  const peer = { context, page, webSocketUrls };
  peers.set(name, peer);
  return peer;
}

async function closePeer(name) {
  const peer = peers.get(name);
  if (!peer) return;
  peers.delete(name);
  contexts.delete(peer.context);
  await peer.context.close();
}

let roomId;
try {
  const health = await fetch(`${API_BASE}/health`);
  if (!health.ok) throw new Error(`API health failed with HTTP ${health.status}`);

  roomId = await createRoom();
  const sessionUrl = `${WEB_BASE}/join/${roomId}/session`;
  console.log(`ROOM_READY ${roomId}`);

  const a = await newPeer("A");
  const b = await newPeer("B");
  await joinRoom(a.page, sessionUrl);
  assertSignalingEndpoint(a, roomId, "A");
  await joinRoom(b.page, sessionUrl);
  assertSignalingEndpoint(b, roomId, "B");
  await waitForConnected(a.page, b.page);
  console.log("TWO_PEER_DATACHANNEL_OPEN");
  await pingRoundTrip(a.page, "A_INITIAL");
  await pingRoundTrip(b.page, "B_INITIAL");

  // Abrupt close must be handled by peer-left, not only by local context cleanup.
  await closePeer("B");
  await waitForState(a.page, "signaling", 20_000);
  await assertRemoteCleared(a.page, "A after B left");
  console.log("REMOTE_DISCONNECT_CLEAN");

  // The surviving signaling session must accept a replacement peer without reload.
  const replacement = await newPeer("R");
  await joinRoom(replacement.page, sessionUrl);
  assertSignalingEndpoint(replacement, roomId, "R");
  await waitForConnected(a.page, replacement.page);
  console.log("RECONNECT_WITHOUT_RELOAD_OK");

  // M1 remains strictly two-peer. A third admitted participant is isolated in
  // signaling and must never replace or renegotiate the established link.
  const c = await newPeer("C");
  await joinRoom(c.page, sessionUrl);
  assertSignalingEndpoint(c, roomId, "C");
  await pageDelay(750);
  await assertState(a.page, "connected", "A after C joined");
  await assertState(replacement.page, "connected", "R after C joined");
  await assertState(c.page, "signaling", "C while A and R are connected");
  await assertRemoteCleared(c.page, "isolated C");
  await pingRoundTrip(a.page, "A_WITH_ISOLATED_THIRD");
  await pingRoundTrip(replacement.page, "R_WITH_ISOLATED_THIRD");
  console.log("THREE_PEER_ISOLATION_OK");

  // When one established peer leaves, the isolated newcomer may become the
  // sole remote without any page reload.
  await closePeer("R");
  await waitForConnected(a.page, c.page);
  await pingRoundTrip(c.page, "C_PROMOTED_AFTER_R_LEFT");
  console.log("ISOLATED_PEER_PROMOTION_OK");

  await closePeer("C");
  await waitForState(a.page, "signaling", 20_000);
  await assertRemoteCleared(a.page, "A after all remotes left");
  console.log("REPEATED_DISCONNECT_CLEAN");

  console.log("\nM1 E2E PASSED");
} catch (error) {
  console.error("M1 E2E FAILED:", error instanceof Error ? error.message : String(error));
  for (const [name, peer] of peers) {
    console.error(`--- ${name} tail ---`);
    console.error((await mainText(peer.page)).slice(-1500));
  }
  process.exitCode = 1;
} finally {
  await Promise.allSettled([...contexts].map((context) => context.close()));
  await browser.close();
}

function pageDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
