// M1 validation: two independent browser contexts (real Chromium via
// Playwright) join the same Jupiter room, establish a WebRTC DataChannel
// P2P, and exchange ping/pong.
//
// Usage: node scripts/m1-browser-e2e.mjs <roomId> [apiBase]
import { chromium } from 'playwright'

const roomId = process.argv[2]

if (!roomId) {
  console.error('usage: node scripts/m1-browser-e2e.mjs <roomId>')
  process.exit(1)
}

const sessionUrl = `http://localhost:3000/join/${roomId}/session`

async function stateText(page) {
  return page.evaluate(() => document.querySelector('main')?.innerText ?? '')
}

/** Click "Join room" with retries until signaling shows in the event log. */
async function joinRoom(page) {
  await page.goto(sessionUrl)
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Join room' }).click().catch(() => {})
    await page.waitForTimeout(1500)
    const text = await stateText(page)
    if (/signaling: connected/.test(text)) return
  }
  throw new Error('peer failed to reach signaling: connected')
}

const browser = await chromium.launch()
const ctxA = await browser.newContext()
const ctxB = await browser.newContext()
const a = await ctxA.newPage()
const b = await ctxB.newPage()

try {
  // Peer A joins and waits alone.
  await joinRoom(a)
  if (!/room is empty/.test(await stateText(a))) {
    // Room not empty (stale peer); still fine — proceed.
    console.log('note: room was not empty when A joined')
  }
  console.log('A joined')

  // Peer B joins; A should offer, B answer, DataChannel opens on both.
  await joinRoom(b)
  console.log('B joined')

  await a.waitForFunction(
    () => /State\nconnected/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 30000 },
  )
  await b.waitForFunction(
    () => /State\nconnected/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 30000 },
  )
  console.log('BOTH_DATACHANNEL_OPEN')

  // A sends ping; B auto-answers pong.
  await a.getByRole('button', { name: 'Send ping' }).click()
  await b.waitForFunction(
    () => /Last received\nping/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 10000 },
  )
  console.log('B_RECEIVED_PING')
  await a.waitForFunction(
    () => /Last received\npong/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 10000 },
  )
  console.log('A_RECEIVED_PONG')

  // Bidirectional: B sends ping too.
  await b.getByRole('button', { name: 'Send ping' }).click()
  await a.waitForFunction(
    () => /Last received\nping/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 10000 },
  )
  await b.waitForFunction(
    () => /Last received\npong/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 10000 },
  )
  console.log('BIDIRECTIONAL_PING_PONG_OK')

  // Disconnect detection: B leaves, A must leave connected state.
  await b.getByRole('button', { name: 'Leave' }).click().catch(() => {})
  await ctxB.close()
  await a.waitForFunction(
    () => /State\n(disconnected|reconnecting|failed)/.test(document.querySelector('main')?.innerText ?? ''),
    { timeout: 20000 },
  )
  console.log('DISCONNECT_DETECTED')

  console.log('\nM1 E2E PASSED')
} catch (err) {
  console.error('M1 E2E FAILED:', err.message)
  console.error('--- A tail ---')
  console.error((await stateText(a)).slice(-1000))
  console.error('--- B tail ---')
  console.error((await stateText(b)).slice(-1000))
  process.exitCode = 1
} finally {
  await browser.close()
}
