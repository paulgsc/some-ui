/**
 * The retired study-nudge worker (`public/sw.js`, #3691) leaves nothing
 * behind in a browser that registered the old one.
 *
 * `public/sw.js` is a plain `public/` asset, never bundled or type-checked,
 * so only a real browser can say it runs. This serves it as shipped from a
 * throwaway origin (`http://127.0.0.1` is a secure context), registers it as
 * the old app did, and checks that the registration is gone once it has
 * activated.
 */

import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { Server } from "node:http"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKER = readFileSync(resolve(HERE, "../../public/sw.js"), "utf8")

let server: Server
let origin = ""

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url?.startsWith("/sw.js")) {
      response.writeHead(200, { "Content-Type": "text/javascript" })
      response.end(WORKER)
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

test("the retired worker unregisters itself once it activates", async ({
  page,
}) => {
  await page.goto(origin)
  const settled = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    })
    const worker =
      registration.installing ?? registration.waiting ?? registration.active
    if (!worker) return false
    const done = (): boolean =>
      worker.state === "activated" || worker.state === "redundant"
    if (done()) return true
    return new Promise<boolean>((resolve) => {
      worker.addEventListener("statechange", () => {
        if (done()) resolve(true)
      })
    })
  })
  expect(settled).toBe(true)

  await expect
    .poll(() =>
      page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length
      )
    )
    .toBe(0)
})
