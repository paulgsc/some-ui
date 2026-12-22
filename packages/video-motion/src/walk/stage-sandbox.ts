/**
 * The sandbox stage: an app's own built pages, served from one made-up
 * origin with every other request refused, in a Chromium with nothing else
 * in it. Suspender Ledger's popup is walked here (`./suspender-ledger`).
 */

import { readFile } from "node:fs/promises"
import { extname, join, normalize } from "node:path"
import type { Page } from "playwright-core"
import { chromium } from "playwright-core"

import type { Stage } from "./run"

/** The sandbox's origin: a reserved name, so nothing real is ever reached. */
const SANDBOX = "http://sandbox.invalid"

/** Snips are taken at twice the CSS size, sharp in a 1080-wide frame. */
const SCALE = 2

export type SandboxStageSpec = {
  readonly kind: "sandbox"
  /** The build's own version, which the walk shows. */
  readonly version: string
  /** The page the walk opens, under the sandbox's origin. */
  readonly page: string
  /** The folder of built files the sandbox serves. */
  readonly root: string
  readonly viewport: { readonly width: number; readonly height: number }
  /** Run in the page before its own scripts: the sample data's stand-ins. */
  readonly sandbox: (page: Page) => Promise<void>
}

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
}

/** A request `serve` answers: a narrow view of Playwright's Route. */
export type ServedRoute = {
  request(): { url(): string; method(): string }
  abort(why: string): Promise<void>
  fulfill(answer: {
    status?: number
    contentType?: string
    body: string | Buffer
  }): Promise<void>
}

/** Where `serve` stands between a page and the network: a browser context, which a test can stand in. */
export type ServingContext = {
  routeWebSocket(
    pattern: string,
    handler: (socket: { close(): unknown }) => unknown
  ): Promise<unknown>
  route(
    pattern: string,
    handler: (route: ServedRoute) => Promise<void>
  ): Promise<unknown>
}

/** What a stage serves in place of the network. */
type Served = {
  /** The folder of built files. */
  readonly root: string
  readonly origin: string
  /** An app with one page: every route is `index.html`, and only a `GET` is answered. */
  readonly onePage?: true
  /** Told of a file the page asks for that the build lacks. */
  readonly missing: (path: string) => void
  /** Told of a request for anywhere else, which is refused either way. */
  readonly foreign?: (url: URL) => void
}

/**
 * Serves a build at its origin and refuses every other request, sockets
 * included; a file the page asks for that the build lacks is said to
 * `missing`, since a lost stylesheet or script draws a screen that isn't the
 * app's.
 */
export async function serve(
  context: ServingContext,
  { root, origin, onePage, missing, foreign }: Served
): Promise<void> {
  await context.routeWebSocket("**", (socket) => socket.close())
  await context.route("**/*", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) {
      foreign?.(url)
      await route.abort("blockedbyclient")
      return
    }
    if (onePage && request.method() !== "GET") {
      await route.fulfill({ status: 404, body: "" })
      return
    }
    const asked = normalize(join(root, decodeURIComponent(url.pathname)))
    if (!asked.startsWith(normalize(root))) {
      await route.abort("accessdenied")
      return
    }
    const file =
      onePage && extname(asked) === "" ? join(root, "index.html") : asked
    try {
      await route.fulfill({
        body: await readFile(file),
        contentType: TYPES[extname(file)] ?? "application/octet-stream",
      })
    } catch {
      if (url.pathname !== "/favicon.ico") missing(url.pathname)
      await route.fulfill({ status: 404, body: "" })
    }
  })
}

/** The page settled: fonts loaded and two frames drawn since the last change. */
export async function settlePage(page: Page): Promise<void> {
  await page.waitForLoadState("load")
  // A string, run in the page: Node's types have no document.
  await page.evaluate(
    "document.fonts.ready.then(() => new Promise((done) =>" +
      " requestAnimationFrame(() => requestAnimationFrame(done))))"
  )
}

export async function openSandboxStage(
  spec: SandboxStageSpec,
  chrome: string,
  scheme: "light" | "dark" = "dark"
): Promise<Stage> {
  const browser = await chromium.launch({ executablePath: chrome })
  try {
    const context = await browser.newContext({
      viewport: spec.viewport,
      deviceScaleFactor: SCALE,
      colorScheme: scheme,
      reducedMotion: "reduce",
      locale: "en-US",
      timezoneId: "UTC",
    })
    const page = await context.newPage()
    // A script error means the screen is not the app's: the walk fails.
    const errors: Array<string> = []
    page.on("pageerror", (e) => errors.push(e.message))
    await serve(context, {
      root: spec.root,
      origin: SANDBOX,
      missing: (path) => errors.push(`${path} is not built`),
    })
    await spec.sandbox(page)
    return {
      page,
      version: spec.version,
      viewport: { ...spec.viewport, scale: SCALE },
      origin: SANDBOX,
      place: (x, y) => ({ x, y }),
      open: async (init): Promise<void> => {
        for (const content of init) await page.addInitScript({ content })
        await page.goto(`${SANDBOX}/${spec.page}`)
      },
      settle: (): Promise<void> => settlePage(page),
      shoot: async (path): Promise<void> => {
        await page.screenshot({ path, animations: "disabled", caret: "hide" })
      },
      problems: (): ReadonlyArray<string> => errors,
      close: () => browser.close(),
    }
  } catch (e) {
    await browser.close()
    throw e
  }
}
