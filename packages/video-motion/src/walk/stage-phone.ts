/**
 * The phone stage (C2741, #2980): the Android app's own build
 * (`apps/mobile`'s `build:web`, at whatever commit it was made from) in
 * Chromium at a phone's size, its native half played by stand-ins
 * (`./native-half`) and home by the stand-in home
 * (`apps/mobile/compat/stub-home.mjs`) on a story sample. A guide's screens
 * are walked here, where no emulator runs: the page, its styles and its
 * records are the app's own. What only Android draws (its status bar, a
 * permission's question, the share sheet) is not here, so a walk that needs
 * one is the APK stage's.
 *
 * Every request the page makes for anywhere but the app is refused, and any
 * but the public reads the app makes by design fails the walk, so no live
 * data, and nothing of the owner's, can reach a picture.
 */

import { readFile } from "node:fs/promises"
import { extname, join, normalize } from "node:path"
import type { Page } from "playwright-core"
import { chromium } from "playwright-core"

import type { PluginAnswers } from "./native-half"
import { nativeHalf } from "./native-half"
import type { Stage } from "./run"
import { APP, OFFLINE_BY_DESIGN } from "./stage-apk"
import { settlePage, TYPES } from "./stage-sandbox"

/**
 * A 16:9 phone in CSS px, and three device px to each: beside a guide's taps
 * it is as wide as the 16:9 frame lets a phone be, so its words read large.
 */
const PHONE_SCREEN = { width: 412, height: 732 } as const
const SCALE = 3

export type PhoneStageSpec = {
  readonly kind: "phone"
  /** The folder of the app's build (`apps/www/dist` after `build:web`). */
  readonly root: string
  /** What the build is, as the walk says it: its commit. */
  readonly version: string
  /** The route the walk opens on. */
  readonly path: string
  /** The stand-in home. */
  readonly home: string
  /** The clock's time as the walk opens, running on from there. */
  readonly at: string
  readonly timezone: string
  /** The plugins the sample answers for. */
  readonly plugins: PluginAnswers
  /** The app theme's light or dark. */
  readonly scheme: "light" | "dark"
}

/** The name the bridge calls the runner by. */
const BINDING = "someuiNative"

/**
 * Serves the build at the app's origin, every route its one page, as
 * Capacitor's server does.
 */
async function serve(
  page: Page,
  root: string,
  refused: (url: string) => void
): Promise<void> {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== APP) {
      if (!OFFLINE_BY_DESIGN.some((host) => url.href.startsWith(host)))
        refused(`${url.origin} was asked for`)
      await route.abort("blockedbyclient")
      return
    }
    const asked = normalize(join(root, decodeURIComponent(url.pathname)))
    const file = extname(asked) === "" ? join(root, "index.html") : asked
    // Only a page is answered with the page: anything else asked of the
    // app's own origin (its API) is the page's own to answer, and got here
    // because it didn't.
    if (route.request().method() !== "GET") {
      await route.fulfill({ status: 404, body: "" })
      return
    }
    if (!asked.startsWith(normalize(root))) {
      await route.abort("accessdenied")
      return
    }
    try {
      await route.fulfill({
        body: await readFile(file),
        contentType: TYPES[extname(file)] ?? "application/octet-stream",
      })
    } catch {
      refused(`${url.pathname} is not built`)
      await route.fulfill({ status: 404, body: "" })
    }
  })
}

export async function openPhoneStage(
  spec: PhoneStageSpec,
  chrome: string,
  scheme: "light" | "dark" = spec.scheme
): Promise<Stage> {
  const browser = await chromium.launch({
    executablePath: chrome,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  })
  try {
    const context = await browser.newContext({
      viewport: PHONE_SCREEN,
      deviceScaleFactor: SCALE,
      colorScheme: scheme,
      reducedMotion: "reduce",
      hasTouch: true,
      isMobile: true,
      locale: "en-US",
      timezoneId: spec.timezone,
      permissions: ["microphone", "clipboard-read", "clipboard-write"],
      serviceWorkers: "block",
    })
    await context.clock.install({ time: new Date(spec.at) })
    const page = await context.newPage()
    const errors: Array<string> = []
    page.on("pageerror", (e) => errors.push(e.message))
    await serve(page, spec.root, (why) => errors.push(why))
    const native = nativeHalf(spec.home, spec.plugins)
    await page.exposeFunction(BINDING, native.call)
    return {
      page,
      version: spec.version,
      viewport: { ...PHONE_SCREEN, scale: SCALE },
      origin: APP,
      place: (x, y) => ({ x, y }),
      open: async (init): Promise<void> => {
        await page.addInitScript({ content: native.script(BINDING) })
        for (const content of init) await page.addInitScript({ content })
        await page.goto(`${APP}${spec.path}`)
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
