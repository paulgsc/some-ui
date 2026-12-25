/**
 * **RDL1: a pinned file whose host asks to be asked later is asked again.**
 *
 * - _Claim:_ `download`, and under CI `readPinned`
 *   (packages/video-render/src/pinned.ts), tries a file up to three times when
 *   the connection fails, or the host answers 5xx or 429, waiting longer after
 *   a 429, and gives up at once on any other refusal.
 * - _Family:_ what the host does (no connection, one that breaks off
 *   mid-file, 429, 5xx, another 4xx; for `readPinned`, no answer at all) ×
 *   when it stops doing it (by the last try, never).
 * - _Proof:_ this file, and packages/video-render
 *   `src/__tests__/pinned.test.ts`, each pair.
 * - _Tolerance:_ a host still answering 429 after 45 s fails the build, or the
 *   test that reads it. The two CI steps that fetch a promo's data by curl
 *   ask three times whatever the refusal, a missing file's too.
 */
import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"

import { download } from "./download.mjs"

const URL = "https://fonts.example/a.ttf"
let waits

beforeEach(() => {
  waits = []
  mock.method(console, "warn", () => undefined)
  mock.method(globalThis, "setTimeout", (go, ms) => {
    waits.push(ms)
    queueMicrotask(go)
  })
})
afterEach(() => mock.restoreAll())

/** A host that does `what` for `times` asks, then sends the file. */
function host(what, times) {
  let asked = 0
  mock.method(globalThis, "fetch", () => {
    asked += 1
    if (asked > times) return Promise.resolve(new Response("font"))
    if (what === "a break mid-file") {
      const body = new ReadableStream({
        start: (file) => file.error(new TypeError("terminated")),
      })
      return Promise.resolve(new Response(body))
    }
    return typeof what === "number"
      ? Promise.resolve(new Response("", { status: what }))
      : Promise.reject(new TypeError("fetch failed"))
  })
  return () => asked
}

for (const [what, expected] of [
  ["no connection", [1_000, 2_000]],
  ["a break mid-file", [1_000, 2_000]],
  [500, [1_000, 2_000]],
  [503, [1_000, 2_000]],
  [429, [15_000, 30_000]],
]) {
  test(`RDL1: ${what}, then the file: asked again until it comes`, async () => {
    const asked = host(what, 2)
    assert.equal(String(await download(URL)), "font")
    assert.equal(asked(), 3)
    assert.deepEqual(waits, expected)
  })
  test(`RDL1: ${what} every time: gives up after three, and says so`, async () => {
    const asked = host(what, Infinity)
    await assert.rejects(download(URL), /gave up after 3 attempts/)
    assert.equal(asked(), 3)
    assert.deepEqual(waits, expected)
  })
}

for (const status of [400, 403, 404, 410]) {
  test(`RDL1: ${status} is an answer: not asked again`, async () => {
    const asked = host(status, Infinity)
    await assert.rejects(download(URL), new RegExp(`HTTP ${status}$`))
    assert.equal(asked(), 1)
    assert.deepEqual(waits, [])
  })
}
