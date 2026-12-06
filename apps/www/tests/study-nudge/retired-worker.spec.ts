/**
 * The retired study-nudge worker (`public/sw.js`, #3691) leaves nothing
 * behind in a browser that registered the old one.
 *
 * `public/sw.js` is a plain `public/` asset, never bundled or type-checked,
 * so only a real browser can say it runs. This serves a stand-in for the old
 * worker from a throwaway origin (`http://127.0.0.1` is a secure context),
 * registers it as the old app did and shows a nudge from it, then serves the
 * retired worker as shipped and lets the browser update to it, as a returning
 * visit does. The registration must be gone.
 *
 * Not reached here, and said rather than implied: the push subscription it
 * drops (headless Chromium has no push service to subscribe with) and the
 * nudge it closes (once a registration is gone, Chromium lists none of its
 * notifications whether they were closed or not, so no assertion could tell).
 */

import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { Server } from "node:http"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"

const HERE = dirname(fileURLToPath(import.meta.url))
const RETIRED = readFileSync(resolve(HERE, "../../public/sw.js"), "utf8")
/** The old worker, as far as this test needs it: it installs and stays. */
const OLD = `self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))`
/** The tag the old worker showed every nudge under. */
const NUDGE_TAG = "some-ui.study-nudge"

let server: Server
let origin = ""
let worker = OLD

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url?.startsWith("/sw.js")) {
      response.writeHead(200, {
        "Content-Type": "text/javascript",
        "Cache-Control": "no-store",
      })
      response.end(worker)
      return
    }
    response.writeHead(200, { "Content-Type": "text/html" })
    response.end("<!doctype html><title>retired worker</title><body></body>")
  })
  await new Promise<void>((done) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : 0
      origin = `http://127.0.0.1:${port}`
      done()
    })
  })
})

test.afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()))
})

test("an old worker, updated to the retired one, unregisters", async ({
  context,
  page,
}) => {
  worker = OLD
  await context.grantPermissions(["notifications"], { origin })
  await page.goto(origin)
  const shown = await page.evaluate(async (tag) => {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" })
    const registration = await navigator.serviceWorker.ready
    await registration.showNotification("A session is waiting", { tag })
    return (await registration.getNotifications({ tag })).length
  }, NUDGE_TAG)
  expect(shown).toBe(1)

  worker = RETIRED
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/")
    await registration?.update()
  })

  await expect
    .poll(() =>
      page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length
      )
    )
    .toBe(0)
})
