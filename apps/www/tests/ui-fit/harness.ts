/**
 * Plumbing for the fixture sweeps: the viewport sizes they sweep, the pages
 * (`./panel-page`, `./phone-page`) built with www's own config, served over
 * HTTP, the measure of what leaves a fixture's rect, and a walk that taps
 * through screens measuring at each. Never `file://`: Chromium blocks
 * cross-origin ES module loads from a file origin, every panel then renders
 * an empty root, and a sweep that does not check for that passes having
 * measured nothing.
 */

import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer, type Server } from "node:http"
import { dirname, extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { holdStill, type Tap } from "@tests/layout-invariants/stays-put"

import type { FitActions } from "./phone-page/fit-actions"

const __dirname = dirname(fileURLToPath(import.meta.url))

/** Repo root, from `apps/www/tests/ui-fit`. */
const REPO_ROOT = resolve(__dirname, "../../../..")

/** A fixture page as `pnpm --filter www <script>` builds it. */
type FitBuild = {
  /** The build directory, from the repo root; `WWW_FIT_HARNESS_DIST` and `WWW_FIT_PHONE_DIST` move them. */
  readonly dir: string
  /** The page's path inside that build: Vite keeps the source's layout. */
  readonly path: string
  readonly script: string
}

/**
 * The panel page (`./panel-page`). `out/` because it is ignored at any
 * depth; the build is not part of `dist/`, which ships.
 */
const PANEL_PAGE: FitBuild = {
  dir: process.env["WWW_FIT_HARNESS_DIST"] ?? "apps/www/out/ui-fit",
  path: "/tests/ui-fit/panel-page/index.html",
  script: "build:fit",
}

/** The phone page (`./phone-page`), built under the Android app's profile. */
const PHONE_PAGE: FitBuild = {
  dir: process.env["WWW_FIT_PHONE_DIST"] ?? "apps/www/out/ui-fit-phone",
  path: "/tests/ui-fit/phone-page/index.html",
  script: "build:fit-phone",
}

export type FitPage = {
  /** The page's URL, at one fixture when given its id. */
  readonly url: (panel?: string) => string
  /** Skips the calling describe when no build is found, outside CI. */
  readonly skipUnbuilt: () => void
  /** Fails when no build is found: under CI a missing build is a failure. */
  readonly expectBuilt: () => void
}

/**
 * Serves a built fixture page for the spec that calls this at its top level.
 * Locally a missing build is a skip with directions; under CI it is a failure,
 * so a build step that broke never turns a sweep into a green run that
 * measured nothing.
 */
function serveFitPage(page: FitBuild): FitPage {
  const dir = resolve(REPO_ROOT, page.dir)
  const built = existsSync(join(dir, page.path))
  let site: StaticSite | null = null
  test.beforeAll(async () => {
    if (built) site = await serve(dir)
  })
  test.afterAll(async () => {
    await site?.close()
  })
  return {
    url: (panel) =>
      `${site!.origin}${page.path}${panel === undefined ? "" : `?panel=${panel}`}`,
    skipUnbuilt: () =>
      test.skip(
        !built && !process.env["CI"],
        `No fixture page at ${dir}. Build one first: ` +
          `pnpm --filter www ${page.script} (or point its env at one).`
      ),
    expectBuilt: () =>
      expect(
        built,
        `No fixture page at ${dir}: run pnpm --filter www ${page.script}.`
      ).toBe(true),
  }
}

/** The panel page (`pnpm --filter www build:fit`), for the panel sweeps. */
export const servePanelPage = (): FitPage => serveFitPage(PANEL_PAGE)

/** The phone page (`pnpm --filter www build:fit-phone`), for the Studio sweep. */
export const servePhonePage = (): FitPage => serveFitPage(PHONE_PAGE)

const PHONE_LANDSCAPE = {
  name: "phone-landscape",
  width: 780,
  height: 390,
} as const

/**
 * Sizes chosen for what they prove, not for device names: the shortest
 * viewport a laptop realistically presents (a browser with devtools docked),
 * a narrow phone, a large desktop - and a phone turned sideways.
 *
 * That last one is here because its absence was load-bearing. Three portrait
 * or landscape-*desktop* sizes cannot fail on a phone in landscape, so a
 * workspace could be genuinely unusable in that orientation and still pass
 * this sweep cleanly - which is not the suite being lenient, it is the suite
 * never having rendered the case at all. The composer's own catalogue box
 * (`apps/www/src/components/composer`) took 82% of a 780x390 window and
 * pushed the wizard's Continue button below the fold for as long as this list
 * had three entries.
 *
 * It is also the orientation that breaks the most assumptions at once, which
 * is exactly why it earns a slot rather than being a fourth variation on the
 * same shape:
 *
 *   - every width breakpoint below `md` reads as true, so a layout believes
 *     it has a tablet's room while the axis it is actually short of is height;
 *   - fixed chrome that is a fine fraction of 780px of height is most of
 *     390px;
 *   - and a document that outgrows the window here does so under chrome that
 *     is pinned to the viewport, which is how a scrolling route tears the
 *     shell's own background (see the `h-svh` note in `sidebar.tsx`).
 *
 * A surface that fits all four has been fitted. A surface that fits the first
 * three has been fitted for people holding their phone the usual way.
 */
export const VIEWPORTS = [
  { name: "short-laptop", width: 1280, height: 560 },
  { name: "phone", width: 390, height: 720 },
  PHONE_LANDSCAPE,
  { name: "desktop", width: 1680, height: 1050 },
] as const

/**
 * The sizes a phone-only surface is swept at: a tall phone, a narrow one,
 * and the same phone on its side as above. A desktop size would measure such
 * a surface on a device that never shows it.
 */
export const PHONE_VIEWPORTS = [
  { name: "phone-tall", width: 412, height: 915 },
  { name: "phone-narrow", width: 360, height: 780 },
  PHONE_LANDSCAPE,
] as const

export const INCIDENT_FIXTURE = "leetype-incident"

/** Every journey state's card (J0), walked by `./jobs-status-fit.spec.ts`. */
export const JOBS_STATUS_FIXTURE = "jobs-status"

/** The phone's code card (RR2), measured by `./code-card-fit.spec.ts`. */
export const CODE_CARD_FIXTURE = "code-card"

/** Every scene of a week of the weekly call (CF1), drawn by `./call-fit.spec.ts`. */
export const CALL_STAGE_FIXTURE = "call-stage"

/** The question, best, beside and deep dive scenes of a Rust Rounds essay (EF1), drawn by `./essay-fit.spec.ts`. */
export const ESSAY_STAGE_FIXTURE = "essay-stage"

/** The scenes of an interview essay its model sets (EF2), drawn by `./interview-essay-fit.spec.ts`. */
export const INTERVIEW_ESSAY_STAGE_FIXTURE = "interview-essay-stage"

/** Practice Home's two buttons, idle and refused (`./intent-failure-fit.spec.ts`). */
export const INTENT_FAILURE_FIXTURE = "intent-failure"

/** Rust Rounds' screens (RR4), walked by `./rust-rounds-fit.spec.ts`. */
export const RUST_ROUNDS_FIXTURE = "rust-rounds"

/** The work tracker asking on return, and the week's time (RR26). */
export const WORK_TRACKER_FIXTURE = "work-tracker"

/** Settings' bar of pages (MD1), measured by `./settings-bar-fit.spec.ts`. */
export const SETTINGS_BAR_FIXTURE = "settings-bar"

/** The take pattern's parts, measured by `./take-pattern-fit.spec.ts`. */
export const TAKE_PATTERN_FIXTURE = "take-pattern"

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
}

export type StaticSite = { origin: string; close: () => Promise<void> }

/**
 * A static file server for a build directory, on an ephemeral port. With
 * `fallback` (a file under `root`, e.g. "index.html"), a path that names no
 * file is answered with it, as an app's client-side routes need.
 */
export function serve(
  root: string,
  { fallback }: { fallback?: string } = {}
): Promise<StaticSite> {
  const isFile = (path: string): boolean =>
    path.startsWith(root) && existsSync(path) && !statSync(path).isDirectory()
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    const asked = join(root, decodeURIComponent(url.pathname))
    const filePath =
      isFile(asked) || fallback === undefined ? asked : join(root, fallback)

    if (!isFile(filePath)) {
      response.writeHead(404).end()
      return
    }

    response.writeHead(200, {
      "content-type": MIME[extname(filePath)] ?? "application/octet-stream",
    })
    createReadStream(filePath).pipe(response)
  })

  return new Promise((resolveServer) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : 0
      resolveServer({
        origin: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })
}

/**
 * Deliberate escapes, matched against `data-fit-intent` on the element or any
 * ancestor. Same shape as the sweep's scroll intents, for the same reason: an
 * opt-out should be a greppable act in the component, not a class name that
 * happens to look intentional.
 */
const ALLOWED_FIT_INTENTS = new Set([
  // A marquee's whole mechanic is translating a track wider than its window.
  "marquee",
  // Decorative motion (particles, glows) that is clipped by design.
  "ambient",
])

/**
 * One way a panel can break the contract, in the terms the fix is written in.
 *
 *   `escape` the element paints outside the granted rect. A panel asking for
 *           more than it was given - `min-h-screen` on a panel root, a row of
 *           chips that will not wrap.
 *   `leak`  a box with a definite size holds content it cannot contain and
 *           does not clip it, so the excess paints over whatever the layout
 *           put next to it. This is #899 exactly: the quiz summary's card was
 *           `h-full` around 950px of content, and the difference landed on the
 *           panel below. A box that sizes to its content cannot leak - its
 *           `scrollHeight` and `clientHeight` are equal - so this only ever
 *           fires where something really did assert a size.
 *   `wide`  a page (`data-scroll-intent="page"`) scrolls sideways. A page's
 *           scroll is for its length, so a tall screen is no finding; a wide
 *           one is, even when nothing in it leaks or escapes, since the box
 *           wider than the phone sizes to its content and the page, which
 *           scrolls, is the clipping ancestor the escape check excuses.
 */
export type Violation = {
  kind: "escape" | "leak" | "wide"
  tag: string
  classes: string
  overY: number
  overX: number
}

/** Everything the panel does that its rect does not permit, worst first. */
export async function findViolations(
  page: Page
): Promise<{ mounted: boolean; violations: Array<Violation> }> {
  return page.evaluate(
    (allowed: Array<string>) => {
      const intents = new Set(allowed)
      const root = document.querySelector("[data-fit-slot]")
      if (!root || root.childElementCount === 0) {
        return { mounted: false, violations: [] }
      }

      const rect = root.getBoundingClientRect()
      const violations: Array<Violation> = []
      const isClipping = (style: CSSStyleDeclaration): boolean =>
        style.overflowX !== "visible" || style.overflowY !== "visible"

      for (const element of Array.from(
        root.querySelectorAll<HTMLElement>("*")
      )) {
        // SVG internals are geometry, not layout - a path's bounding box says
        // nothing about whether the chart drawn from it fits.
        if (element.closest("svg")) continue

        const style = getComputedStyle(element)
        // The overlay plane (toasts, popovers, dialogs) is not part of the
        // layout tree the viewport tiles - see docs/session-viewport.
        if (style.position === "fixed") continue
        // Nothing that paints nothing can overflow: a hover tooltip parked
        // outside the panel at `opacity: 0` is not content spilling out.
        if (
          !element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
            contentVisibilityAuto: true,
          })
        ) {
          continue
        }

        const declared = element.closest("[data-fit-intent]")
        const intent = declared?.getAttribute("data-fit-intent") ?? null
        if (intent !== null && intents.has(intent)) continue

        const tag = element.tagName.toLowerCase()
        const classes = element.className.toString().slice(0, 120)
        const box = element.getBoundingClientRect()

        // A page scrolls down, never across.
        if (element.dataset["scrollIntent"] === "page") {
          const overX = element.scrollWidth - element.clientWidth
          if (overX > 2) {
            violations.push({ kind: "wide", tag, classes, overY: 0, overX })
          }
        }

        // A box that clips or scrolls has resolved its own overflow; what
        // matters then is whether *it* fits, which is measured on its own turn.
        if (!isClipping(style) && element.clientHeight > 0) {
          const overY = element.scrollHeight - element.clientHeight
          const overX = element.scrollWidth - element.clientWidth
          if (overY > 2 || overX > 2) {
            violations.push({ kind: "leak", tag, classes, overY, overX })
            continue
          }
        }

        if (box.width === 0 || box.height === 0) continue

        // Content inside a clipping or scrolling ancestor cannot paint outside
        // the rect however long it is - the ancestor is the one on the hook.
        let clipped = false
        for (
          let ancestor = element.parentElement;
          ancestor && ancestor !== root;
          ancestor = ancestor.parentElement
        ) {
          if (isClipping(getComputedStyle(ancestor))) {
            clipped = true
            break
          }
        }
        if (clipped) continue

        const overY = Math.round(box.bottom - rect.bottom)
        const overX = Math.round(box.right - rect.right)
        // Sub-pixel rounding at fractional zoom is not an overflow.
        if (overY <= 2 && overX <= 2) continue

        violations.push({ kind: "escape", tag, classes, overY, overX })
      }

      violations.sort(
        (a, b) => Math.max(b.overY, b.overX) - Math.max(a.overY, a.overX)
      )
      return { mounted: true, violations: violations.slice(0, 3) }
    },
    [...ALLOWED_FIT_INTENTS]
  )
}

/** One violation, said in the terms of the fix rather than the measurement. */
export function describeViolation(where: string, violation: Violation): string {
  const at = `${where}: <${violation.tag}>`
  const classes = `classes: ${violation.classes}`

  if (violation.kind === "leak") {
    return (
      `${at} holds ${violation.overY}px more content than its own height ` +
      `(and ${violation.overX}px more than its width) and does not clip it, ` +
      `so the excess paints over whatever is laid out next to it. Fit the ` +
      `content to the box — tabs, a measured page, a smaller surface ` +
      `(docs/ui-fit) — or, if the scroll is the interaction, declare it with ` +
      `data-scroll-intent. ${classes}`
    )
  }

  if (violation.kind === "wide") {
    return (
      `${at} is a page that scrolls ${violation.overX}px sideways: something ` +
      `on the screen is wider than the screen. A page scrolls down, never ` +
      `across. Let the wide thing shrink or wrap (min-w-0, flex-wrap, ` +
      `break-words), or give it a scroll of its own declared with ` +
      `data-scroll-intent. ${classes}`
    )
  }

  return (
    `${at} paints ${violation.overY}px below / ${violation.overX}px right ` +
    `of the granted rect — the panel is asking for more room than the layout ` +
    `gave it. Take the rect as given (no min-h-screen on a panel root; wrap ` +
    `rows that cannot fit), or declare the escape with data-fit-intent. ` +
    `${classes}`
  )
}

/** One screen of a walk, and the taps that reach it from the one before. */
export type Stop = {
  readonly screen: string
  readonly go: (page: Page) => Promise<void>
}

/** Taps the first button named `name` on the page, or in an open sheet. */
export const tap = (
  within: Pick<Page, "getByRole">,
  name: string | RegExp
): Promise<void> => within.getByRole("button", { name }).first().click()

/** How long a stays-put spec's test may take: every walk, at one phone. */
const WALKS_MS = 3 * 60 * 1000

/** How long a screen may take to come up, or a fake to answer. */
const SHOWS_MS = 10_000

/** One walk of a stays-put spec: a fixture, opened afresh, and its taps. */
export type Walk = {
  readonly panel: string
  readonly taps: ReadonlyArray<Tap>
  readonly label: string
  /**
   * The button that says the screen is up, any in the fixture's slot if not
   * given; `null` for a screen with none until a fake answers, which is up
   * once the fixture hands over its actions.
   */
  readonly ready?: string | RegExp | null
  /** Opens on an empty phone: what an earlier walk kept is gone. */
  readonly freshStorage?: boolean
  /**
   * The page's clock, held at this time (ms since the epoch) from before it
   * loads, so only the walk moves it (`passes`), however long the walk
   * itself takes; its timers still run. The real clock when absent. It
   * stays held for the rest of the page's life (Playwright can't let it
   * go), so a walk that holds it comes last among a test's walks.
   */
  readonly clock?: number
}

/**
 * The open sheet on top fits the screen, once it has slid in: inside it,
 * nothing across. A sheet is on the overlay plane `findViolations` leaves
 * out (it skips what is fixed, not what is inside it), so it is measured as
 * an overlay instead.
 */
export async function sheetFits(page: Page, where: string): Promise<void> {
  const sheet = page.getByRole("dialog").last()
  await sheet.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished))
  )
  const box = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      across: el.scrollWidth - el.clientWidth,
      screen: { width: window.innerWidth, height: window.innerHeight },
    }
  })
  expect(box.top, `${where}: above the screen`).toBeGreaterThanOrEqual(0)
  expect(box.bottom, `${where}: below the screen`).toBeLessThanOrEqual(
    box.screen.height + 1
  )
  expect(box.left, `${where}: left of the screen`).toBeGreaterThanOrEqual(0)
  expect(box.right, `${where}: right of the screen`).toBeLessThanOrEqual(
    box.screen.width + 1
  )
  expect(box.across, `${where}: scrolls across`).toBeLessThanOrEqual(1)
}

/**
 * On the phone page (`./phone-page`): no violation in the fixture's slot,
 * and nothing in the page's column wider than the phone.
 */
export async function expectFitsPhone(
  page: Page,
  where: string
): Promise<void> {
  const { mounted, violations } = await findViolations(page)
  expect(mounted).toBe(true)
  expect(
    violations.map((violation) => describeViolation(where, violation))
  ).toEqual([])
  const wide = await page.evaluate(() => {
    const body = document.querySelector<HTMLElement>(
      "[data-scroll-intent=page]"
    )!
    return { scroll: body.scrollWidth, room: body.clientWidth }
  })
  expect(wide.scroll, `${where} is wider than the phone`).toBeLessThanOrEqual(
    wide.room + 1
  )
}

/**
 * Opens `url` and waits for its screen. Returns the page's errors, which
 * keep coming in as the walk goes on.
 */
export async function open(
  page: Page,
  url: string,
  {
    ready,
    freshStorage = false,
    clock,
  }: Pick<Walk, "ready" | "freshStorage" | "clock"> = {}
): Promise<Array<string>> {
  const errors: Array<string> = []
  page.on("pageerror", (error) => errors.push(error.message))
  if (clock !== undefined) await page.clock.setFixedTime(clock)
  await page.goto(url, { waitUntil: "load" })
  if (freshStorage) {
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: "load" })
  }
  if (ready === null) {
    await page.waitForFunction(() => window.fitActions !== undefined, null, {
      timeout: SHOWS_MS,
    })
    return errors
  }
  const shown =
    ready === undefined
      ? page.locator("[data-fit-slot] button")
      : page.getByRole("button", { name: ready })
  await expect(shown.first()).toBeVisible({ timeout: SHOWS_MS })
  return errors
}

/**
 * What happens on the page without a tap: the fixture's action `action`
 * (`./phone-page/fit-actions.ts`), given `arg`.
 */
export const happens = (action: string, does: string, arg?: unknown): Tap => ({
  does,
  act: async (page): Promise<void> => {
    await page.waitForFunction(
      (name) => window.fitActions?.[name] !== undefined,
      action,
      { timeout: SHOWS_MS }
    )
    await page.evaluate(
      ([name, given]) => {
        const actions: FitActions | undefined = window.fitActions
        const run = actions?.[name]
        if (run === undefined) throw new Error(`No fit action ${name}.`)
        Reflect.apply(run, undefined, given === undefined ? [] : [given])
      },
      [action, arg] as const
    )
  },
})

/**
 * `ms` pass on the page's clock, held by the walk (`Walk.clock`): it jumps
 * at once, and what reads it on its next tick (a take's cap, a stop on
 * quiet, Undo's moment) sees the time gone by: it waits out two ticks of
 * the page's slowest clock (500 ms), then for `then` to find what it says,
 * showing or, with `hidden`, gone.
 */
export const passes = (
  ms: number,
  does: string,
  {
    then,
    hidden = false,
    reflows,
  }: {
    then: (page: Page) => Locator
    hidden?: boolean
    reflows?: string
  }
): Tap => ({
  does,
  ...(reflows === undefined ? {} : { reflows }),
  act: async (page): Promise<void> => {
    const now = await page.evaluate(() => Date.now())
    await page.clock.setFixedTime(now + ms)
    // Two of the recorder's 500 ms page ticks, so whatever reads the clock
    // has read the new time before anything moves it again.
    await page.waitForTimeout(1_100)
    await then(page)
      .first()
      .waitFor({ state: hidden ? "hidden" : "visible" })
  },
})

/**
 * The day the made-up inbox of Jobs is read on (`seedRequests`,
 * `seedCompany`): a request whose day has gone by leaves its lists (JT10), so
 * on the real clock its screens would empty by themselves.
 */
export const INBOX_CLOCK = Date.parse("2026-12-29T17:00:00Z")

/**
 * Each of `fixtures` on the phone page at each of `PHONE_VIEWPORTS`, one
 * test apiece: it loads without an error, shows what `ready` names (a
 * paragraph, unless a screen says everything in its links), and fits the
 * phone (`expectFitsPhone`). `clock` is the time it is read at, or else the
 * real one, and `shows` what each is there to measure, so none passes empty.
 */
export function fitsEachPhone(
  title: string,
  fixtures: ReadonlyArray<string>,
  ready: "p" | "a" = "p",
  {
    clock,
    shows = {},
  }: {
    readonly clock?: number
    readonly shows?: Readonly<Record<string, ReadonlyArray<string>>>
  } = {}
): void {
  test.describe(title, () => {
    const PAGE = servePhonePage()
    PAGE.skipUnbuilt()
    for (const phone of PHONE_VIEWPORTS) {
      for (const fixture of fixtures) {
        test(`${fixture} at ${phone.name} (${phone.width}x${phone.height})`, async ({
          page,
        }) => {
          PAGE.expectBuilt()
          await page.setViewportSize({
            width: phone.width,
            height: phone.height,
          })
          const errors: Array<string> = []
          page.on("pageerror", (error) => errors.push(error.message))
          if (clock !== undefined) await page.clock.setFixedTime(clock)
          await page.goto(PAGE.url(fixture), { waitUntil: "load" })
          await expect(
            page.locator(`[data-fit-slot] ${ready}`).first()
          ).toBeVisible()
          for (const words of shows[fixture] ?? [])
            await expect(
              page.locator("[data-fit-slot]").getByText(words).first()
            ).toBeVisible()
          expect(errors, errors.join("\n")).toEqual([])
          await expectFitsPhone(page, fixture)
        })
      }
    }
  })
}

/**
 * HS1's walks over the phone page, one test per phone of `PHONE_VIEWPORTS`:
 * each walk on its fixture, opened afresh, every tap measured
 * (`holdStill`). `also` adds tests on the same page.
 */
export function walkEachPhone(
  title: string,
  walks: ReadonlyArray<Walk>,
  also?: (page: FitPage) => void
): void {
  test.describe(title, () => {
    test.describe.configure({ timeout: WALKS_MS })
    const PAGE = servePhonePage()
    PAGE.skipUnbuilt()
    also?.(PAGE)
    for (const phone of PHONE_VIEWPORTS) {
      test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
        page,
      }) => {
        PAGE.expectBuilt()
        await page.setViewportSize({ width: phone.width, height: phone.height })
        const failures: Array<string> = []
        for (const walk of walks) {
          const errors = await open(page, PAGE.url(walk.panel), walk)
          failures.push(...(await holdStill(page, walk.taps, walk.label)))
          expect(errors, `${walk.label}: ${errors.join("\n")}`).toEqual([])
        }
        expect(failures, failures.join("\n")).toEqual([])
      })
    }
  })
}

/**
 * Takes `stops` in order from where the page is, measuring each screen once
 * it settles. Returns what each leaves of the rect, said as the fix and
 * headed `<label>: <screen>` (or the screen alone without a label); a screen
 * that rendered nothing carries the page's `errors` so far.
 */
export async function walk(
  page: Page,
  stops: ReadonlyArray<Stop>,
  label: string | null,
  errors: ReadonlyArray<string>
): Promise<Array<string>> {
  const failures: Array<string> = []
  for (const stop of stops) {
    const where = label === null ? stop.screen : `${label}: ${stop.screen}`
    await stop.go(page)
    // Let a screen that just changed (a reveal scrolling itself into view,
    // say) settle before measuring.
    await page.waitForTimeout(250)
    const { mounted, violations } = await findViolations(page)
    if (!mounted) {
      failures.push(`${where}: rendered nothing. ${errors.join(" | ")}`)
      continue
    }
    for (const violation of violations) {
      failures.push(describeViolation(where, violation))
    }
  }
  return failures
}

/** What each planted fixture is, and how the sweep must report it. */
const PLANTED = {
  // A box (`planted-panel`) holding 900px of content in less, not clipping it.
  leak: {
    seen: (violation: Violation): boolean =>
      violation.kind === "leak" && violation.classes.includes("planted-panel"),
    says:
      "The planted box holds 900px of content in less and does not clip it. " +
      "If this is not reported, the sweep over its page is measuring nothing",
  },
  // A 900px row (`planted-wide`) in the phone page's body, which scrolls.
  wide: {
    seen: (violation: Violation): boolean => violation.kind === "wide",
    says:
      "The planted row is 900px wide, so the page holding it scrolls " +
      "sideways. If this is not reported, the page's scroll hides every " +
      "screen wider than the phone",
  },
} as const

/**
 * The guard the doctrine asks for, on either page: a planted fixture is
 * mounted and reported as what it is. `leak` (the default) is each page's
 * `planted-overflow`; `wide` is the phone page's `planted-wide`. If one is
 * not reported, the sweep over that page cannot see what it plants.
 */
export function expectPlantedSeen(
  { mounted, violations }: { mounted: boolean; violations: Array<Violation> },
  errors: ReadonlyArray<string>,
  planted: keyof typeof PLANTED = "leak"
): void {
  expect(
    mounted,
    `The planted fixture rendered nothing: ${errors.join(" | ")}`
  ).toBe(true)
  const { seen, says } = PLANTED[planted]
  const found = violations.some(seen)
  expect(found, `${says}: ${JSON.stringify(violations)}`).toBe(true)
}
