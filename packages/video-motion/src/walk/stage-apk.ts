/**
 * The APK stage (WALK1, #3282): the debug APK on a booted emulator, freshly
 * installed and paired with the stand-in home on the runner, which answers a
 * story sample (`apps/mobile/walk`). Playwright drives its WebView, as Snips
 * Capture's debug pass does (`apps/www/tests/snips/apk.spec.ts`), and each
 * snip is the emulator's whole screen, its status bar in demo mode: the app
 * as a person holding the phone sees it.
 *
 * Every request the page makes for anywhere but the app and the stand-in
 * home is refused, and any but the public reads the app makes by design
 * fails the walk, so no live data, and nothing of the owner's, can reach a
 * picture.
 */

import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { _android as android } from "playwright-core"

import { heldStill } from "./held-still"
import type { Stage, StageDevice, WalkViewport } from "./run"
import { settlePage } from "./stage-sandbox"

/** Where Capacitor serves the app (`apps/mobile/capacitor.config.ts`). */
export const APP = "https://localhost"

/**
 * Public hosts the APK reads live data from; refused (the emulator has no
 * DNS) and not counted, as Snips Capture does.
 */
export const OFFLINE_BY_DESIGN = [
  "https://api.github.com/",
  "https://raw.githubusercontent.com/",
]

/** How many times a screen is taken, a second apart, waiting for it to hold still. */
const STILL_TRIES = 10

export type ApkStageSpec = {
  readonly kind: "apk"
  /** The app's package (`apps/mobile/capacitor.config.ts`). */
  readonly pkg: string
  /** The route the walk opens on. */
  readonly path: string
  /** The stand-in home, as the emulator reaches it. */
  readonly home: string
  /** The stand-in home's controls, as the runner reaches them (`stub-home.mjs`'s `--control`). */
  readonly control: string
}

/**
 * The stage of an APK walk opening on `path`: our app's package
 * (`apps/mobile/capacitor.config.ts`) against the stand-in home, as the
 * emulator reaches the runner (`apps/mobile/compat/stub-home.mjs`).
 */
export function apkStage(path: string): ApkStageSpec {
  return {
    kind: "apk",
    pkg: "dev.paulgsc.someui",
    path,
    home: "https://10.0.2.2:8787",
    control: "http://127.0.0.1:8788",
  }
}

type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * How the page's CSS px land on the device's screen: the WebView's bounds on
 * the screen (device px) and the page's width in CSS px give the scale. The
 * walk's viewport is the whole screen in CSS px at that scale, so the
 * composition that frames a snip (`promo-feature`) draws taps where they
 * landed.
 */
export function screenPlace(
  webview: Box,
  innerWidth: number,
  screen: { readonly width: number; readonly height: number }
): {
  readonly viewport: WalkViewport
  readonly place: (x: number, y: number) => { x: number; y: number }
} {
  if (innerWidth <= 0 || webview.width <= 0) {
    throw new Error("the WebView has no width")
  }
  const scale = webview.width / innerWidth
  return {
    viewport: {
      width: screen.width / scale,
      height: screen.height / scale,
      scale,
    },
    place: (x, y) => ({
      x: (webview.x + x * scale) / scale,
      y: (webview.y + y * scale) / scale,
    }),
  }
}

/** Where the app's WebView is on the screen, from a `uiautomator dump`, in device px. */
export function webviewBounds(xml: string, pkg: string): Box {
  for (const node of xml.match(/<node\b[^>]*>/g) ?? []) {
    const attr = (name: string): string =>
      new RegExp(`\\b${name}="([^"]*)"`).exec(node)?.[1] ?? ""
    if (attr("class") !== "android.webkit.WebView") continue
    if (attr("package") !== pkg) continue
    const [left, top, right, bottom] = (
      attr("bounds").match(/-?\d+/g) ?? []
    ).map(Number)
    if (
      left === undefined ||
      top === undefined ||
      right === undefined ||
      bottom === undefined
    ) {
      continue
    }
    return { x: left, y: top, width: right - left, height: bottom - top }
  }
  throw new Error("the app's WebView is not on screen")
}

/** One look at the WebView's place: the screen's dump and the page's own width and pixel ratio. */
export type PlaceRead = {
  readonly dump: string
  readonly innerWidth: number
  readonly pixelRatio: number
}

/**
 * The stage could not see the app's WebView laid out (WALK9): `why` names
 * the read that had no width, and `dump` is the screen's last dump, kept
 * beside the walk's failure (`./run`).
 */
export class WebViewNotLaidOut extends Error {
  constructor(
    why: string,
    readonly dump: string
  ) {
    super(`the WebView was never laid out: ${why}`)
    this.name = "WebViewNotLaidOut"
  }
}

/**
 * The WebView's box in `read`, if it is laid out there, or why not. Laid
 * out means the dump's node has width, the page has a width and a pixel
 * ratio (finite, above 0), and the node's width over the page's is the
 * page's own device pixel ratio, not a node read mid-layout. That holds for
 * a page at `width=device-width` and no zoom, as the app's
 * (`apps/www/index.html`).
 */
function laidOut(read: PlaceRead, pkg: string): Box | string {
  let webview: Box
  try {
    webview = webviewBounds(read.dump, pkg)
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
  if (!(webview.width > 0))
    return "the app's WebView is 0 px wide in the screen's dump"
  if (!(read.innerWidth > 0) || !Number.isFinite(read.innerWidth))
    return `the page is ${String(read.innerWidth)} px wide (window.innerWidth)`
  if (!(read.pixelRatio > 0) || !Number.isFinite(read.pixelRatio))
    return `the page's pixel ratio is ${String(read.pixelRatio)}`
  const scale = webview.width / read.innerWidth
  if (!(Math.abs(scale - read.pixelRatio) <= 0.02 * read.pixelRatio)) {
    return `the dump's WebView (${String(webview.width)} px) and the page (${String(read.innerWidth)} CSS px at ${String(read.pixelRatio)}) disagree`
  }
  return webview
}

const sameBox = (a: Box, b: Box): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** How long the stage waits for the WebView to be laid out, and how often it looks (WALK9). */
const LAID_OUT = { ms: 15_000, everyMs: 500, lookMs: 5_000 } as const

/**
 * Look `n`'s one call to the device (WALK9): its own file, dumped and read
 * then removed, the dump ended by the device a second before the look's
 * own `lookMs`, so a look held up past it can't write or remove a later
 * look's file.
 */
export function lookCommand(n: number, lookMs: number): string {
  const file = `/sdcard/walk-ui-${String(n)}.xml`
  const seconds = Math.max(1, Math.floor(lookMs / 1000) - 1)
  return `timeout ${String(seconds)} uiautomator dump ${file} >/dev/null && cat ${file}; rm -f ${file}`
}

/** `p`, or a refusal once `ms` have passed without it (a look that never ends). */
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`it took longer than ${String(ms / 1000)} s`))
      }, ms)
    }),
  ]).finally(() => {
    clearTimeout(timer)
  })
}

/**
 * WALK9: the WebView's place, read once the app's WebView is laid out on
 * screen (`laidOut`) and two looks in a row give it the same box, so a top
 * still moving with the system bars' or the keyboard's insets is not read;
 * never starting a look after `wait.ms`, and holding each look to
 * `wait.lookMs` (a `uiautomator dump` or a page that never answers), so the
 * wait gives up within `wait.ms` and one look's `wait.lookMs`, past timer
 * slack. A dump taken as the app starts, as its keyboard's insets settle or
 * as `uiautomator` turns accessibility on can find the WebView's node not
 * yet laid out (#3489); the stage looks again rather than read that one. A
 * look that throws is a look that saw nothing. Refused with the reason the
 * last look gave, and the last screen's dump a look read (empty when no look
 * read one).
 */
export async function placeWhenLaidOut(
  read: () => Promise<PlaceRead>,
  pkg: string,
  screen: { readonly width: number; readonly height: number },
  wait: {
    readonly ms: number
    readonly everyMs: number
    readonly now: () => number
    readonly sleep: (ms: number) => Promise<void>
    /** How long one look may take. */
    readonly lookMs: number
    /** `p`, or a refusal once `ms` have passed without it. */
    readonly limit: <T>(p: Promise<T>, ms: number) => Promise<T>
  }
): Promise<ReturnType<typeof screenPlace>> {
  const until = wait.now() + wait.ms
  /** The box the look before saw laid out, if it did. */
  let before: Box | null = null
  let dump = ""
  for (;;) {
    let why: string
    try {
      const look = await wait.limit(read(), wait.lookMs)
      // Only a screen's dump is kept as the evidence: not the error a look
      // whose dump failed reads back instead.
      if (look.dump.includes("<hierarchy")) dump = look.dump
      const box = laidOut(look, pkg)
      if (typeof box === "string") {
        why = box
        before = null
      } else if (before !== null && sameBox(before, box)) {
        return screenPlace(box, look.innerWidth, screen)
      } else {
        why =
          before === null
            ? "the WebView was laid out only on the last look"
            : "the WebView's box was still moving"
        before = box
      }
    } catch (e) {
      why = `the look failed: ${e instanceof Error ? e.message : String(e)}`
      before = null
    }
    if (wait.now() + wait.everyMs > until) {
      throw new WebViewNotLaidOut(why, dump)
    }
    await wait.sleep(wait.everyMs)
  }
}

/** The version the installed package says it is (`dumpsys package`). */
export function versionOf(dumpsys: string): string {
  const name = /versionName=(\S+)/.exec(dumpsys)?.[1]
  if (name === undefined) throw new Error("the app is not installed")
  return name
}

/**
 * `ms` (since the epoch) as toybox `date -u` sets it: `MMDDhhmmCCYY.ss` in
 * UTC, as walk-apk.sh sets FROZEN_AT.
 */
export function toyboxDate(ms: number): string {
  const d = new Date(ms)
  const two = (n: number): string => String(n).padStart(2, "0")
  return `${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}${String(d.getUTCFullYear())}.${two(d.getUTCSeconds())}`
}

/** How far the device's clock may sit from where a jump set it, read straight after: the call's own time. */
const JUMP_SLACK_MS = 5_000

/** How long a page may take to say it is seen again, once its app is brought back. */
const RESUME_MS = 15_000

/** What the device's control needs: a shell on the device, a wait for the page to be seen again, and a pause. */
export type DevicePorts = {
  /** Runs `command` on the device; what it printed. */
  readonly shell: (command: string) => Promise<string>
  /** Posts to the stand-in home's control `path` (`/away`, `/calm`); refused unless it answers. */
  readonly control: (path: string) => Promise<void>
  /**
   * Waits until the page says it is seen (`document.visibilityState`);
   * refused past `ms`. Only for coming back: a page going away runs no
   * frames to answer with, so leaving is read on the device.
   */
  readonly waitVisible: (ms: number) => Promise<void>
  readonly sleep: (ms: number) => Promise<void>
  /** The page's address now. */
  readonly where: () => Promise<string>
}

/**
 * The app's plain icon, as a person taps it to come back: MainActivity by
 * name. Not any launcher entry of the package (`monkey -p`, which picks
 * one at random): each wing's icon is a launcher alias too, and a wing's
 * icon switches to that wing (run 49716010042 came back on Cast).
 */
export function launcherCommand(pkg: string): string {
  return `am start -n ${pkg}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`
}

/** The path of a page's address. */
const pathOf = (url: string): string => new URL(url).pathname

/** How long `resume` lets the page settle once it is seen again, before reading where it is. */
const SETTLE_BACK_MS = 1_000

/** How often `resume` asks the device which activity is resumed. */
const LEFT_EVERY_MS = 250

/** The device's question: which activity is resumed now. */
export const RESUMED_COMMAND =
  "dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity'"

/**
 * Whether `pkg` is the resumed activity in `dump` (`RESUMED_COMMAND`'s
 * lines): `mResumedActivity` on older images, `topResumedActivity` on newer,
 * each naming the component as `<pkg>/<activity>`.
 */
export function resumedIs(dump: string, pkg: string): boolean {
  return dump
    .split("\n")
    .some(
      (line) =>
        /\b(mResumedActivity|topResumedActivity)\b/.test(line) &&
        line.includes(` ${pkg}/`)
    )
}

/**
 * The APK stage's device (C2426), over `ports`. As root (trust-ca.sh left
 * adbd so, as walk-apk.sh's own setting of the clock needs), `jump` moves
 * the kernel's wall clock and reads it back: the page's timers run on the
 * monotonic clock and never see it, only its wall clock. `resume` presses
 * Home, waits until the device no longer has the app resumed, so a Home
 * that did not take fails, sets the clock to `awayTo` if given (time
 * passing while the phone is put away; never back), then starts the app's plain icon
 * (`launcherCommand`), which on a running app resumes where it was
 * (MainActivity's onNewIntent), and waits for the page to be seen again on
 * the address it left: a return that lands elsewhere fails.
 *
 * WALK12: `resume` brings the app back on the page it left, whichever of
 * the package's launcher entries exist; the tests named for it hold it.
 */
export function apkDevice(pkg: string, ports: DevicePorts): StageDevice {
  const wallClock = async (): Promise<number> => {
    const said = (await ports.shell("date +%s")).trim()
    if (!/^\d+$/.test(said)) {
      throw new Error(`the device's clock read as "${said}"`)
    }
    return Number(said) * 1000
  }
  /** Sets the clock to `to`, forward only from `from` (read now when not given), and reads it back. */
  const setClock = async (to: number, read?: number): Promise<void> => {
    const from = read ?? (await wallClock())
    if (!(to > from)) {
      throw new Error(
        `the device's clock would go back, from ${new Date(from).toISOString()} to ${new Date(to).toISOString()}`
      )
    }
    await ports.shell(`date -u ${toyboxDate(to)}`)
    const after = await wallClock()
    if (!(Math.abs(after - to) <= JUMP_SLACK_MS)) {
      throw new Error(
        `the device's clock reads ${new Date(after).toISOString()}, not the ${new Date(to).toISOString()} it was set to`
      )
    }
  }
  const device: StageDevice = {
    wallClock,
    // `/calm` also ends a /busy or /slow, which no walk sets.
    network: (at): Promise<void> =>
      ports.control(at === "away" ? "/away" : "/calm"),
    jump: async (minutes): Promise<void> => {
      const from = await wallClock()
      await setClock(from + minutes * 60_000, from)
    },
    resume: async (awayTo): Promise<void> => {
      const leftAt = pathOf(await ports.where())
      await ports.shell("input keyevent KEYCODE_HOME")
      let left = false
      for (let waited = 0; waited <= RESUME_MS; waited += LEFT_EVERY_MS) {
        if (!resumedIs(await ports.shell(RESUMED_COMMAND), pkg)) {
          left = true
          break
        }
        await ports.sleep(LEFT_EVERY_MS)
      }
      if (!left) {
        throw new Error(
          `the app was still the resumed activity ${String(RESUME_MS / 1000)} s after Home`
        )
      }
      // Time passes while the phone is put away, as it does for a person.
      if (awayTo !== undefined) await setClock(awayTo)
      // `am start` says a refusal on its output and still exits 0; on a
      // running app its success reads "Warning: Activity not started, its
      // current task has been brought to the front", which is no refusal.
      const started = await ports.shell(launcherCommand(pkg))
      if (/^Error|Exception occurred while executing/m.test(started)) {
        throw new Error(`the app's icon did not start it: ${started.trim()}`)
      }
      await ports.waitVisible(RESUME_MS)
      // A wing's return navigates after the page is seen again (MainActivity's
      // someui:wing event); a breath lets such a move land before the check.
      await ports.sleep(SETTLE_BACK_MS)
      // The path is what tells one wing from another; a query or hash the
      // page rewrites on its own is no other page.
      const back = pathOf(await ports.where())
      if (back !== leftAt) {
        throw new Error(`the app came back on ${back}, not ${leftAt}`)
      }
    },
  }
  return device
}

/** The PNG's size, read from its header. */
function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

export async function openApkStage(
  spec: ApkStageSpec,
  scheme: "light" | "dark" = "light"
): Promise<Stage> {
  const device = (await android.devices()).at(0)
  if (!device) throw new Error("no device: the emulator is not up")
  try {
    const version = versionOf(
      (await device.shell(`dumpsys package ${spec.pkg}`)).toString("utf8")
    )
    const webview = await device.webView({ pkg: spec.pkg })
    const page = await webview.page()
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme })
    const errors: Array<string> = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.route("**/*", async (route) => {
      const url = route.request().url()
      if (
        url.startsWith(APP) ||
        url.startsWith(spec.home) ||
        /^(data|blob|capacitor):/.test(url)
      ) {
        await route.continue()
        return
      }
      if (!OFFLINE_BY_DESIGN.some((host) => url.startsWith(host))) {
        errors.push(`${url} was asked for`)
      }
      await route.abort("internetdisconnected")
    })
    // Read from the accessibility tree, as Snips Capture's release pass reads
    // the screen: `device.info` needs Playwright's driver app on the device.
    // Each look its own file, in one call the device ends (`lookCommand`).
    let looks = 0
    const look = async (): Promise<PlaceRead> => {
      looks += 1
      const read = await device.shell(lookCommand(looks, LAID_OUT.lookMs))
      return {
        dump: read.toString("utf8"),
        innerWidth: Number(await page.evaluate("window.innerWidth")),
        pixelRatio: Number(await page.evaluate("window.devicePixelRatio")),
      }
    }
    const { viewport, place } = await placeWhenLaidOut(
      look,
      spec.pkg,
      pngSize(await device.screenshot()),
      {
        ...LAID_OUT,
        now: () => Date.now(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        limit: within,
      }
    )
    return {
      page,
      version,
      viewport,
      origin: APP,
      place,
      open: async (init): Promise<void> => {
        for (const content of init) await page.addInitScript({ content })
        await page.goto(`${APP}${spec.path}`)
      },
      settle: (): Promise<void> => settlePage(page),
      shoot: async (path, moving): Promise<void> => {
        await writeFile(
          path,
          moving
            ? await device.screenshot()
            : // The last screen if none held: a phone's clock or a spinner
              // may never stop, and the walk still wants its picture.
              (await heldStill(() => device.screenshot(), STILL_TRIES, 1_000))
                .png
        )
      },
      record: async (out): Promise<() => Promise<void>> => {
        const tmp = `/sdcard/portfolio-walk-${String(process.pid)}.mp4`
        const pid = (
          await device.shell(
            `screenrecord --size 720x1280 --bit-rate 2200000 --time-limit 120 ${tmp} </dev/null >/dev/null 2>&1 & echo $!`
          )
        )
          .toString()
          .trim()
        if (!/^\d+$/.test(pid))
          throw new Error("The emulator did not start screenrecord")
        return async (): Promise<void> => {
          try {
            await device.shell(
              `kill -2 ${pid} 2>/dev/null || true; for n in 1 2 3 4 5 6 7 8; do kill -0 ${pid} 2>/dev/null || break; sleep 0.25; done`
            )
            const movie = await device.shell(`cat ${tmp}`)
            if (movie.length < 1024)
              throw new Error("The emulator produced no screen recording")
            await writeFile(join(out, "screen.mp4"), movie)
          } finally {
            await device.shell(`rm -f ${tmp}`)
          }
        }
      },
      problems: (): ReadonlyArray<string> => errors,
      device: apkDevice(spec.pkg, {
        shell: async (command) =>
          (await device.shell(command)).toString("utf8"),
        waitVisible: async (ms) => {
          await page.waitForFunction(
            "document.visibilityState === 'visible'",
            undefined,
            { timeout: ms }
          )
        },
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        where: () => Promise.resolve(page.url()),
        control: async (path) => {
          const said = await fetch(`${spec.control}${path}`, { method: "POST" })
          if (!said.ok) {
            throw new Error(
              `the stand-in home's ${path} answered ${String(said.status)}`
            )
          }
        },
      }),
      close: () => device.close(),
    }
  } catch (e) {
    await device.close()
    throw e
  }
}
