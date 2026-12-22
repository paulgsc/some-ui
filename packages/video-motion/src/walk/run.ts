/**
 * A scripted walk of an app, replayed on a stage that holds only sample data
 * (SFEED7, the smallest part; WALK1, #3282), driven by Playwright step by
 * step. Each step's screen is kept as a still (a snip), and each tap as where
 * it landed and when, on the walk's own timeline, never the clock's: a walk's
 * snips and `walk.json` are a function of the app's build and the sample, on
 * one machine.
 *
 * One runner, four stages (C860, C1431, C2741): the same steps and the same
 * `walk.json`, whether the app is a built web page in a sandbox
 * (`./stage-sandbox`), the APK on an emulator (`./stage-apk`), the APK's own
 * build in Chromium (`./stage-phone`) or a throwaway Grafana
 * (`./stage-grafana`). A new stage is a new case of `StageSpec`
 * and of `openStage`'s switch, never a second runner. What a step does is a
 * closed union too (`Action`), each case handled once here.
 *
 * A probe walk (C2426) also moves the device's clock (`jump`), sends the
 * app to the background and back (`resume`) and reads page storage after a
 * step (`Step.reads`); it then leaves `evidence.json` beside its snips
 * (`./evidence`). Only a stage with a device (`Stage.device`, the APK's)
 * can jump or resume.
 */

import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { assertNever } from "@some-ui/core-utils"
import type { WalkFile } from "@some-ui/video-render"
import type { Page } from "playwright-core"
import { errors } from "playwright-core"

import type { CarStretch } from "./car"
import { carScript } from "./car"
import type { StepEvidence, WalkEvidence } from "./evidence"
import {
  PAGE_CLOCK,
  PageClockSchema,
  readsScript,
  ReadsSchema,
  wantsEvidence,
} from "./evidence"
import type { Microphone } from "./microphone"
import { microphoneScript } from "./microphone"
import type { ApkStageSpec } from "./stage-apk"
import { openApkStage, WebViewNotLaidOut } from "./stage-apk"
import type { GrafanaStageSpec } from "./stage-grafana"
import { openGrafanaStage } from "./stage-grafana"
import type { PhoneStageSpec } from "./stage-phone"
import { openPhoneStage } from "./stage-phone"
import type { SandboxStageSpec } from "./stage-sandbox"
import { openSandboxStage } from "./stage-sandbox"

/** What a step does before its screen is taken. */
type Action =
  /** The first step: the screen the walk opens on. */
  | { readonly kind: "open" }
  /** Tap a control, a Playwright selector; `reopen` loads the page again after, as reopening a popup does. */
  | {
      readonly kind: "tap"
      readonly target: string
      readonly reopen?: true
      /**
       * A control the app shows at its own moment (a sheet that comes when it
       * is due): tapped if it is on screen within `OPTIONAL_MS`, else nothing
       * is tapped, and a probe's `evidence.json` says it was absent.
       */
      readonly optional?: true
    }
  /** Type into a field, which is tapped first, as a person would. */
  | { readonly kind: "type"; readonly target: string; readonly text: string }
  | { readonly kind: "fill"; readonly target: string; readonly text: string }
  /** Tap a control that asks for a file, and give it `file`, as a person picks one from the phone (C2741). */
  | { readonly kind: "pick"; readonly target: string; readonly file: string }
  /**
   * Make a sample record through the app's own API on the page (C2741), so
   * a screen that lists the phone's records has some; no tap is shown, and
   * an answer that isn't a success fails the step.
   */
  | {
      readonly kind: "ask"
      readonly method: "POST" | "PATCH" | "PUT"
      readonly path: string
      readonly body: unknown
    }
  /** Hold on the screen for a while of real time (a take recording), shown once it has passed. */
  | { readonly kind: "dwell"; readonly ms: number }
  /** Go to another page of the stage's own origin, a path and query (a dashboard's next panel). */
  | { readonly kind: "visit"; readonly path: string }
  /**
   * Bring a part of the page below the fold into view, a Playwright selector
   * (a list's last part on a phone), as a person's swipe would; no tap is shown.
   */
  | { readonly kind: "scroll"; readonly target: string }
  /**
   * Move the device's wall clock forward by `minutes` (C2426), as a test's
   * jump: no time passes on the page's timers, only on its wall clock. The
   * screen is taken once the page settles and holds still (`settle`,
   * `shoot`), which can take seconds, so a minute's tick may already have
   * followed it: `evidence.json` says when it was taken.
   */
  | { readonly kind: "jump"; readonly minutes: number }
  /** Send the app to the background and bring it back, as a person leaving and coming back does. */
  | {
      readonly kind: "resume"
      /**
       * The instant the device's clock is set to while the app is away
       * (C2428): a jump, marked as one, to a time the walk names, so real
       * time spent in the steps before it never adds up.
       */
      readonly at?: string
    }
  /** Pick an option of a native select by its words, as a person picks from the list (C2428). */
  | { readonly kind: "select"; readonly target: string; readonly label: string }
  /**
   * The stand-in home answers again (`home`) or stops answering (`away`), as
   * a phone on and off the home network finds it (C2428). Only a stage with
   * a device can.
   */
  | { readonly kind: "network"; readonly at: "home" | "away" }

/** One step: its action, then the screen it leaves, held `holdMs` on the walk's timeline. */
export type Step = {
  readonly label: string
  readonly action: Action
  /** A selector to see before the screen is taken: what the step is waiting for. */
  readonly until?: string
  /** The screen moves by nature (a take recording, a level ring): take it as it is, without waiting for it to hold still. */
  readonly moving?: true
  readonly holdMs: number
  /** Page storage keys read once the screen is taken, into `evidence.json` (C2426). */
  readonly reads?: ReadonlyArray<string>
  /** What the step's screen rests on that the walk made up (the car, the home network), said in `evidence.json`. */
  readonly mocked?: ReadonlyArray<string>
  /**
   * How long the step may wait for `until`, in place of `UNTIL_MS`: for a screen
   * that moves only on the app's own timer (Clock's minute tick, WALK14),
   * at most `WAIT_MAX_MS`.
   */
  readonly waitMs?: number
}

/** Where the walk is played: a closed union, one case per stage. */
type StageSpec =
  | SandboxStageSpec
  | ApkStageSpec
  | PhoneStageSpec
  | GrafanaStageSpec

export type Walk = {
  readonly app: string
  readonly stage: StageSpec
  /** A microphone the page is given in place of the device's (WALK3). */
  readonly microphone?: Microphone
  /**
   * The page's storage as the walk's story has it, by key (#3937): each
   * key set before the page's own scripts first read it, and never over
   * what the page has kept since, so a walk's own taps stay kept.
   */
  readonly storage?: Readonly<Record<string, string>>
  /** The car's Bluetooth, played to the page by a stand-in for the phone's car link (`./car`, C2427). */
  readonly car?: ReadonlyArray<CarStretch>
  readonly steps: ReadonlyArray<Step>
}

/** The script that seeds `storage` into a page before its own run. */
export function storageScript(
  storage: Readonly<Record<string, string>>
): string {
  return `(() => {
  const seed = ${JSON.stringify(storage)}
  for (const [key, value] of Object.entries(seed))
    if (window.localStorage.getItem(key) === null)
      window.localStorage.setItem(key, value)
})()`
}

/** The viewport a walk's places are in: CSS px, each `scale` px of a snip. */
export type WalkViewport = {
  readonly width: number
  readonly height: number
  readonly scale: number
}

/** A stage's device, where it has one (the APK's emulator): its own clock and its app's lifecycle. */
export type StageDevice = {
  /** The device's wall clock, ms since the epoch. */
  readonly wallClock: () => Promise<number>
  /** Moves the wall clock forward by `minutes`; refused unless the device then says so. */
  readonly jump: (minutes: number) => Promise<void>
  /**
   * Sends the app to the background and brings it back, once its page says
   * it is seen again; with `awayTo` (ms since the epoch), the wall clock is
   * set to it while the app is away, forward only.
   */
  readonly resume: (awayTo?: number) => Promise<void>
  /** Turns the stand-in home's answers on (`home`) or off (`away`). */
  readonly network: (at: "home" | "away") => Promise<void>
}

/**
 * A stage, open: the page the steps drive, and how its screen is taken.
 * Opened by `openStage`, closed by the runner.
 */
export type Stage = {
  readonly page: Page
  /** The app's version, as its build says. */
  readonly version: string
  /** The snips' size, in `place`'s units. */
  readonly viewport: WalkViewport
  /** Where a point of the page (CSS px) is on the snip, in the viewport's units. */
  readonly place: (x: number, y: number) => { x: number; y: number }
  /** The origin a `visit` goes to: the stage's own pages, never another's. */
  readonly origin: string
  /** Opens the walk's first page, with `init` run before the page's own scripts. */
  readonly open: (init: ReadonlyArray<string>) => Promise<void>
  /** The page held still, ready to be taken. */
  readonly settle: () => Promise<void>
  /** The whole snip, written to `path`; once still, unless the screen is `moving`. */
  readonly shoot: (path: string, moving: boolean) => Promise<void>
  /** Why the screen is not the app's, if it is not (a script error, a request refused). */
  readonly problems: () => ReadonlyArray<string>
  readonly record?: (path: string) => Promise<() => Promise<void>>
  /** The device the stage drives, if it has one: only then can a walk jump or resume. */
  readonly device?: StageDevice
  readonly close: () => Promise<void>
}

/** A part of the page an action finds: a narrow view of Playwright's Locator. */
type ActingLocator = {
  first(): ActingLocator
  boundingBox(): Promise<{
    x: number
    y: number
    width: number
    height: number
  } | null>
  click(): Promise<void>
  fill(text: string): Promise<void>
  pressSequentially(text: string): Promise<void>
  selectOption(option: { label: string }): Promise<unknown>
  scrollIntoViewIfNeeded(options: { timeout: number }): Promise<void>
  waitFor(options: { state: "visible"; timeout: number }): Promise<void>
}

/**
 * What a step's action and its evidence ask of a stage: a narrow view of
 * `Stage`, which every stage is, so a test can stand one in.
 */
export type ActingStage = {
  readonly page: {
    locator(selector: string): ActingLocator
    reload(): Promise<unknown>
    goto(url: string): Promise<unknown>
    waitForTimeout(ms: number): Promise<void>
    waitForEvent(event: "filechooser"): Promise<{
      setFiles(file: string): Promise<void>
    }>
    evaluate(expression: string): Promise<unknown>
  }
  readonly place: Stage["place"]
  readonly origin: string
  readonly device?: StageDevice
}

/** What a walk leaves beside its snips, as `walk.json`: `@some-ui/video-render`'s, which a cards essay plays too. */
export { WalkFileSchema } from "@some-ui/video-render"
export type { WalkFile } from "@some-ui/video-render"

/** How long before a step's screen its tap lands, so the ring is seen first. */
export const TAP_LEAD_MS = 400

/** How long an optional tap waits for its control to come. */
const OPTIONAL_MS = 3_000

/** A step's action left nothing to tap: an optional control the app did not show. */
const ABSENT = "absent"

/** How long a step may wait for what it is waiting for. */
const UNTIL_MS = 20_000

/** The longest a step may say it waits for what it waits for (`Step.waitMs`). */
export const WAIT_MAX_MS = 120_000

/** How long `step` waits for its `until`. */
export const untilMsOf = (step: Pick<Step, "waitMs">): number =>
  step.waitMs ?? UNTIL_MS

/** A made-up origin a visit's path is resolved against, to see it stays there. */
const ANY_STAGE = "http://stage.invalid"

/**
 * A path of the stage's own origin, as the URL parser reads it: `//host`,
 * `/\\host` and a tab or newline inside all leave the origin, so the parsed
 * origin is what is checked, never the text.
 */
function onStage(path: string): boolean {
  if (!path.startsWith("/")) return false
  try {
    return new URL(path, ANY_STAGE).origin === ANY_STAGE
  } catch {
    return false
  }
}

/** Every reason `steps` can't be walked, before anything is opened. */
export function stepProblems(
  steps: ReadonlyArray<Step>
): ReadonlyArray<string> {
  const problems: Array<string> = []
  if (steps.length === 0) problems.push("the walk has no steps")
  steps.forEach((step, i) => {
    const opens = step.action.kind === "open"
    if (i === 0 && !opens) problems.push(`${step.label}: the first step opens`)
    if (i > 0 && opens)
      problems.push(`${step.label}: only the first step opens`)
    if (step.holdMs <= 0) problems.push(`${step.label}: it is held no time`)
    if (step.action.kind === "dwell" && step.action.ms <= 0) {
      problems.push(`${step.label}: it dwells no time`)
    }
    if (step.action.kind === "scroll" && step.action.target.trim() === "") {
      problems.push(`${step.label}: it scrolls to nothing`)
    }
    if (step.action.kind === "visit" && !onStage(step.action.path)) {
      problems.push(`${step.label}: it visits a path of the stage, from /`)
    }
    if (
      step.action.kind === "jump" &&
      !(Number.isInteger(step.action.minutes) && step.action.minutes > 0)
    ) {
      problems.push(`${step.label}: it jumps a whole number of minutes ahead`)
    }
    if (
      step.action.kind === "resume" &&
      step.action.at !== undefined &&
      !Number.isFinite(Date.parse(step.action.at))
    ) {
      problems.push(`${step.label}: it comes back at a time that is no time`)
    }
    if (
      step.waitMs !== undefined &&
      !(
        Number.isInteger(step.waitMs) &&
        step.waitMs > 0 &&
        step.waitMs <= WAIT_MAX_MS
      )
    ) {
      problems.push(
        `${step.label}: it waits a whole number of ms, up to ${String(WAIT_MAX_MS)}`
      )
    }
    if (step.waitMs !== undefined && step.until === undefined) {
      problems.push(`${step.label}: it waits for nothing`)
    }
    if (step.reads?.some((key) => key.trim() === "") === true) {
      problems.push(`${step.label}: it reads a key with no name`)
    }
  })
  return problems
}

/**
 * The stage `spec` names, open; `chrome` is asked for only by a stage that
 * draws with its own browser. `scheme` is the light or dark its page is told
 * the reader prefers, each stage's own where none is given; Grafana draws in
 * its own theme, so it takes none.
 */
function openStage(
  spec: StageSpec,
  chrome: () => string,
  scheme: "light" | "dark" | undefined
): Promise<Stage> {
  switch (spec.kind) {
    case "sandbox": {
      return openSandboxStage(spec, chrome(), scheme)
    }
    case "apk": {
      return openApkStage(spec, scheme)
    }
    case "phone": {
      return openPhoneStage(spec, chrome(), scheme)
    }
    case "grafana": {
      if (scheme !== undefined)
        return Promise.reject(
          new Error("a Grafana walk draws in Grafana's own theme: no --theme")
        )
      return openGrafanaStage(spec, chrome())
    }
    default: {
      return assertNever(spec)
    }
  }
}

/** Where the centre of `target` is on the snip, or a refusal naming the step. */
async function centreOf(
  stage: ActingStage,
  label: string,
  target: string
): Promise<{ x: number; y: number }> {
  const box = await stage.page.locator(target).first().boundingBox()
  if (!box) throw new Error(`${label}: ${target} is not on screen`)
  const at = stage.place(box.x + box.width / 2, box.y + box.height / 2)
  return { x: Math.round(at.x), y: Math.round(at.y) }
}

/** The stage's device, or a refusal naming the step that needed one. */
function deviceOf(stage: ActingStage, label: string): StageDevice {
  if (stage.device === undefined) {
    throw new Error(`${label}: this stage has no device to move or resume`)
  }
  return stage.device
}

/** Does `action` on the stage's page; the tap it shows, if any. */
export async function act(
  stage: ActingStage,
  label: string,
  action: Action
): Promise<{ x: number; y: number } | typeof ABSENT | null> {
  const { page } = stage
  switch (action.kind) {
    case "open": {
      return null
    }
    case "tap": {
      if (action.optional) {
        const shown = await page
          .locator(action.target)
          .first()
          .waitFor({ state: "visible", timeout: OPTIONAL_MS })
          .then(
            () => true,
            (e: unknown) => {
              // Only a wait that ran out means absent; any other failure is the step's.
              if (e instanceof errors.TimeoutError) return false
              throw e
            }
          )
        if (!shown) return ABSENT
      }
      const at = await centreOf(stage, label, action.target)
      await page.locator(action.target).first().click()
      if (action.reopen) await page.reload()
      return at
    }
    case "type": {
      const at = await centreOf(stage, label, action.target)
      const field = page.locator(action.target).first()
      await field.click()
      await field.pressSequentially(action.text)
      return at
    }
    case "fill": {
      const at = await centreOf(stage, label, action.target)
      await page.locator(action.target).first().fill(action.text)
      return at
    }
    case "pick": {
      const at = await centreOf(stage, label, action.target)
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.locator(action.target).first().click(),
      ])
      await chooser.setFiles(action.file)
      return at
    }
    case "ask": {
      const { method, path, body } = action
      if (!onStage(path)) throw new Error(`${label}: ${path} leaves the stage`)
      const status = await page.evaluate(
        `fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`
      )
      if (typeof status !== "number" || status < 200 || status > 299)
        throw new Error(
          `${label}: ${method} ${path} answered ${String(status)}`
        )
      return null
    }
    case "dwell": {
      await page.waitForTimeout(action.ms)
      return null
    }
    case "scroll": {
      // Only as far as it takes: a part already in view stays where it is.
      // The snip is still the stage's whole screen, so its shape is the
      // walk's (`walkPictureProblem`, WALK10) whether or not it scrolled.
      await page
        .locator(action.target)
        .first()
        .scrollIntoViewIfNeeded({ timeout: UNTIL_MS })
      return null
    }
    case "visit": {
      // A path of the stage's own origin (`stepProblems` refused any other),
      // resolved against the stage, never the page, which may have moved.
      const to = new URL(action.path, stage.origin)
      if (to.origin !== new URL(stage.origin).origin) {
        throw new Error(`${label}: ${action.path} leaves the stage`)
      }
      await page.goto(to.toString())
      return null
    }
    case "jump": {
      await deviceOf(stage, label).jump(action.minutes)
      return null
    }
    case "resume": {
      await deviceOf(stage, label).resume(
        action.at === undefined ? undefined : Date.parse(action.at)
      )
      return null
    }
    case "select": {
      const at = await centreOf(stage, label, action.target)
      await page
        .locator(action.target)
        .first()
        .selectOption({ label: action.label })
      return at
    }
    case "network": {
      await deviceOf(stage, label).network(action.at)
      return null
    }
    default: {
      return assertNever(action)
    }
  }
}

/**
 * What was on screen when a step failed, for reading the failure: the
 * picture as `failed.png` and the page's words as `failed.txt`, beside the
 * snips. Best effort: a stage too broken to answer leaves neither.
 */
async function leftAt(stage: Stage, out: string, label: string): Promise<void> {
  try {
    await stage.shoot(join(out, "failed.png"), true)
    const words = String(
      await stage.page.evaluate("document.body ? document.body.innerText : ''")
    )
    await writeFile(join(out, "failed.txt"), `${label}\n\n${words}\n`)
  } catch {
    // Ignored: what was on screen is extra; the step's own error, which the
    // walk throws next, is the failure.
  }
}

/** What `step` left, read once its screen `file` was taken, `elapsedMs` into the walk. */
export async function evidenceOf(
  stage: ActingStage,
  step: Step,
  file: string,
  elapsedMs: number,
  absent: boolean
): Promise<StepEvidence> {
  const device =
    stage.device === undefined
      ? null
      : new Date(await stage.device.wallClock()).toISOString()
  const page = PageClockSchema.parse(await stage.page.evaluate(PAGE_CLOCK))
  const reads = step.reads ?? []
  return {
    step: step.label,
    snip: file,
    elapsedMs: Math.round(elapsedMs),
    device,
    page,
    ...(step.action.kind === "jump"
      ? { jumpedMinutes: step.action.minutes }
      : {}),
    ...(step.action.kind === "resume" && step.action.at !== undefined
      ? { jumpedTo: step.action.at }
      : {}),
    ...(step.action.kind === "resume" ? { resumed: true as const } : {}),
    ...(step.action.kind === "network" ? { network: step.action.at } : {}),
    ...(step.mocked === undefined ? {} : { mocked: step.mocked }),
    ...(absent ? { absent: true as const } : {}),
    ...(reads.length === 0
      ? {}
      : {
          storage: ReadsSchema.parse(
            await stage.page.evaluate(readsScript(reads))
          ),
        }),
  }
}

/**
 * `evidence.json`, written after every step, so a walk that fails part way
 * still leaves the record of each step before it.
 */
async function writeEvidence(
  out: string,
  app: string,
  version: string,
  steps: ReadonlyArray<StepEvidence>
): Promise<void> {
  const made: WalkEvidence = {
    schema: "some-ui.walk-evidence/1",
    app,
    version,
    steps,
  }
  await writeFile(
    join(out, "evidence.json"),
    `${JSON.stringify(made, null, 1)}\n`
  )
}

/** How a walk's stage shows a theme (theme-palette.ts, `walkLook`). */
export type WalkLook = {
  /** The light or dark the page is told the reader prefers: an extension's popup follows it. */
  readonly scheme: "light" | "dark"
  /** Run before the page's own scripts: our app's stored theme. */
  readonly init: ReadonlyArray<string>
}

/**
 * Replays `walk` on its stage, writing its snips and `walk.json` to `out`;
 * with a `look` (theme-palette.ts), in that theme's light or dark, the
 * look's scripts run before the page's own.
 */
export async function runWalk(
  walk: Walk,
  chrome: () => string,
  out: string,
  look?: WalkLook
): Promise<WalkFile> {
  const refused = stepProblems(walk.steps)
  if (refused.length > 0) throw new Error(refused.join("; "))
  await mkdir(join(out, "snips"), { recursive: true })
  const stage = await openStage(walk.stage, chrome, look?.scheme).catch(
    async (e: unknown): Promise<never> => {
      // The screen as the stage last saw it (WALK9, #3489), the failure's
      // evidence: no page is open yet to leave failed.png from.
      if (e instanceof WebViewNotLaidOut) {
        await writeFile(join(out, "failed-ui.xml"), e.dump)
      }
      throw e
    }
  )
  let stopRecording: (() => Promise<void>) | undefined
  try {
    // The first step's page: a failure opening it is that step's too.
    const first = walk.steps[0]?.label ?? walk.app
    try {
      await stage.open([
        ...(look?.init ?? []),
        ...(walk.microphone === undefined
          ? []
          : [microphoneScript(walk.microphone)]),
        ...(walk.storage === undefined ? [] : [storageScript(walk.storage)]),
        ...(walk.car === undefined ? [] : [carScript(walk.car)]),
      ])
      await stage.settle()
    } catch (e) {
      await leftAt(stage, out, first)
      const said = e instanceof Error ? e.message : String(e)
      throw new Error(`${first}: ${said}`, { cause: e })
    }

    if (
      process.env["PORTFOLIO_RECORD_WALKS"] === "1" &&
      stage.record !== undefined
    ) {
      stopRecording = await stage.record(out)
    }
    const recordingStarted = performance.now()
    const recorded: Array<{ label: string; startMs: number; endMs: number }> =
      []
    const snips: Array<WalkFile["snips"][number]> = []
    const taps: Array<WalkFile["taps"][number]> = []
    const evidence: Array<StepEvidence> = []
    const keepEvidence = wantsEvidence(walk.steps)
    const walkStarted = performance.now()
    let atMs = 0
    for (const [i, step] of walk.steps.entries()) {
      const startMs = performance.now() - recordingStarted
      try {
        const acted = await act(stage, step.label, step.action)
        const absent = acted === ABSENT
        const tapped = absent ? null : acted
        if (tapped) {
          taps.push({ label: step.label, atMs: atMs - TAP_LEAD_MS, ...tapped })
        }
        if (step.until !== undefined) {
          await stage.page
            .locator(step.until)
            .first()
            .waitFor({ state: "visible", timeout: untilMsOf(step) })
        }
        await stage.settle()
        const problems = stage.problems()
        if (problems.length > 0) {
          throw new Error(
            `${step.label}: the page failed: ${problems.join("; ")}`
          )
        }
        const file = `snips/${String(i + 1).padStart(2, "0")}.png`
        await stage.shoot(join(out, file), step.moving === true)
        snips.push({ file, label: step.label, atMs })
        if (keepEvidence) {
          evidence.push(
            await evidenceOf(
              stage,
              step,
              file,
              performance.now() - walkStarted,
              absent
            )
          )
          await writeEvidence(out, walk.app, stage.version, evidence)
        }
        if (stopRecording !== undefined)
          recorded.push({
            label: step.label,
            startMs,
            endMs: performance.now() - recordingStarted,
          })
        atMs += step.holdMs
      } catch (e) {
        await leftAt(stage, out, step.label)
        // Every failure names its step, whichever part of it failed.
        const said = e instanceof Error ? e.message : String(e)
        throw said.startsWith(`${step.label}: `)
          ? e
          : new Error(`${step.label}: ${said}`, { cause: e })
      }
    }
    const made: WalkFile = {
      schema: "some-ui.walk/1",
      app: walk.app,
      version: stage.version,
      viewport: stage.viewport,
      snips,
      taps,
      lengthMs: atMs,
    }
    await writeFile(
      join(out, "walk.json"),
      `${JSON.stringify(made, null, 1)}\n`
    )
    if (stopRecording !== undefined) {
      const stop = stopRecording
      stopRecording = undefined
      await new Promise((resolve) => setTimeout(resolve, 1_200))
      await stop()
      await writeFile(
        join(out, "screen-timing.json"),
        `${JSON.stringify(recorded, null, 2)}\n`
      )
    }
    return made
  } catch (e) {
    // A walk that fails with its recording running stops it, and its own
    // failure stays the one said: a recording that won't stop rides along.
    const stop = stopRecording
    stopRecording = undefined
    if (stop !== undefined) {
      try {
        await stop()
      } catch (stopped) {
        throw new AggregateError(
          [e, stopped],
          e instanceof Error ? e.message : String(e),
          { cause: stopped }
        )
      }
    }
    throw e
  } finally {
    await stage.close()
  }
}
