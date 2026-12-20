import { readFileSync } from "node:fs"
import { DASHBOARD_WALKS } from "@some-ui/video-render"
import { CAR_MOCKED_KEY, carScript, EDGE_LOOK_MS } from "@video-motion/walk/car"
import { clock } from "@video-motion/walk/clock"
import { clockDay, faceTime, MOCKED } from "@video-motion/walk/clock-day"
import { clockJump } from "@video-motion/walk/clock-jump"
import {
  NOTICE_CLOSE,
  TIMESHEET_BUTTON,
} from "@video-motion/walk/clock-screens"
import { wantsEvidence } from "@video-motion/walk/evidence"
import * as dashboards from "@video-motion/walk/home-dashboards"
import {
  homeCall,
  homeCores,
  homePipelines,
  homePressure,
  homeServer,
  homeServerRows,
  panelPath,
  rowPath,
  SAMPLE_BAND,
  SERVER_GROUPINGS,
} from "@video-motion/walk/home-dashboards"
import { jobs } from "@video-motion/walk/jobs"
import {
  clipOf,
  microphoneScript,
  murmurWav,
} from "@video-motion/walk/microphone"
import { renders } from "@video-motion/walk/renders"
import type { Step, Walk } from "@video-motion/walk/run"
import {
  stepProblems,
  storageScript,
  untilMsOf,
  WAIT_MAX_MS,
} from "@video-motion/walk/run"
import { rustRounds } from "@video-motion/walk/rust-rounds"
import type { PlaceRead } from "@video-motion/walk/stage-apk"
import {
  apkDevice,
  launcherCommand,
  lookCommand,
  placeWhenLaidOut,
  RESUMED_COMMAND,
  resumedIs,
  screenPlace,
  toyboxDate,
  versionOf,
  webviewBounds,
  WebViewNotLaidOut,
} from "@video-motion/walk/stage-apk"
import { ROW_PARAM, walkScreen } from "@video-motion/walk/stage-grafana"
import {
  walkthroughProblems,
  WalkthroughSchema,
} from "@video-motion/walkthrough"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

/** Jobs' story sample (WALK2), which the stand-in home answers and the walk reads. */
const sample = jobs.sample.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../../../apps/www/tests/walk/jobs-week.json",
        import.meta.url
      ),
      "utf8"
    )
  )
)

const open: Step = { label: "Opens", action: { kind: "open" }, holdMs: 1000 }
const tap: Step = {
  label: "Taps",
  action: { kind: "tap", target: "button" },
  holdMs: 1000,
}

describe("a walk's steps (WALK1)", () => {
  it("open first, and only first, each held some time", () => {
    expect(stepProblems([open, tap])).toEqual([])
    expect(stepProblems([])).toEqual(["the walk has no steps"])
    expect(stepProblems([tap, open])).toEqual([
      "Taps: the first step opens",
      "Opens: only the first step opens",
    ])
    expect(
      stepProblems([
        open,
        { label: "Waits", action: { kind: "dwell", ms: 0 }, holdMs: 0 },
      ])
    ).toEqual(["Waits: it is held no time", "Waits: it dwells no time"])
  })

  it("a scroll names the part it brings into view", () => {
    const scroll = (target: string): Step => ({
      label: "Scrolls",
      action: { kind: "scroll", target },
      holdMs: 1000,
    })
    expect(stepProblems([open, scroll('h2:has-text("Coming")')])).toEqual([])
    expect(stepProblems([open, scroll(" ")])).toEqual([
      "Scrolls: it scrolls to nothing",
    ])
  })

  it("Jobs' walk reads its story sample and walks in order", () => {
    const walk = jobs.walk(sample)
    expect(walk.stage.kind).toBe("apk")
    expect(stepProblems(walk.steps)).toEqual([])
    expect(walk.steps[0]?.until).toBe(`text=${sample.walk.title}`)
  })
})

/** A file of the repository, as text. */
const repoFile = (path: string): string =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8")

/**
 * The string literals of the files at `paths`, their comments left out, so a
 * reworded control can't pass on a comment that still says the old words.
 */
const literalsOf = (paths: ReadonlyArray<string>): ReadonlyArray<string> =>
  paths.flatMap((path) =>
    [
      ...repoFile(path)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "")
        .matchAll(/"((?:[^"\\]|\\.)*)"|`([^`]*)`/g),
    ].map((m) => m[1] ?? m[2] ?? "")
  )

/** The words on screen a walk's selectors wait for, tap or scroll to. */
const selectorTexts = (walk: Walk): ReadonlyArray<string> =>
  walk.steps
    .flatMap((step) => [
      step.until ?? "",
      step.action.kind === "tap" || step.action.kind === "scroll"
        ? step.action.target
        : "",
    ])
    .flatMap((selector) =>
      [
        ...selector.matchAll(
          /has-text\("([^"]+)"\)|aria-label="([^"]+)"|text=(.+)$/g
        ),
      ].map((m) => m[1] ?? m[2] ?? m[3] ?? "")
    )

/** The week a test rewrites in the snips' sample, the rest kept as it is. */
const WEEK_ROUTE = "GET /api/v1/rust-weeks/2026-w45"
const SampleRoutes = z.looseObject({
  routes: z.record(z.string(), z.looseObject({ body: z.unknown() })),
})
const WeekBody = z.looseObject({
  week: z.looseObject({
    tickets: z.array(
      z.looseObject({
        forks: z.array(z.looseObject({ options: z.array(z.looseObject({})) })),
      })
    ),
  }),
})

describe("Clock's walk (#3937)", () => {
  const sample: unknown = JSON.parse(
    repoFile("apps/www/tests/walk/clock-morning.json")
  )

  it("reads its story sample, seeds it as the page's storage, and walks in order", () => {
    const read = clock.sample.parse(sample)
    const walk = clock.walk(read)
    expect(walk.storage).toEqual(read.storage)
    expect(stepProblems(walk.steps)).toEqual([])
  })

  it("looks only for words Clock's screens say", () => {
    // The modes' names are the seed's (`mode-seed.ts`, #3965), not words'.
    const literals = literalsOf([
      "apps/www/src/lib/clock/words.ts",
      "apps/www/src/lib/clock/offer-words.ts",
      "apps/www/src/lib/clock/mode-seed.ts",
    ])
    const said = selectorTexts(clock.walk(clock.sample.parse(sample)))
    expect(said).toContain("Practice that fits now")
    for (const text of said) expect(literals, text).toContain(text)
  })

  it("seeds a key the page has not kept, and never over one it has", () => {
    const kept = new Map([["kept", "the page's own"]])
    const localStorage = {
      getItem: (key: string): string | null => kept.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        kept.set(key, value)
      },
    }
    // The script as the page runs it, before its own scripts.
    new Function("window", storageScript({ kept: "seed", fresh: "seed" }))({
      localStorage,
    })
    expect(Object.fromEntries(kept)).toEqual({
      kept: "the page's own",
      fresh: "seed",
    })
  })
})

describe("Clock's time-jump probe (C2425, C2426)", () => {
  const jumpSample: unknown = JSON.parse(
    repoFile("apps/www/tests/walk/clock-projects.json")
  )
  const walk = clockJump.walk(clockJump.sample.parse(jumpSample))

  it("seeds its sample, jumps once past My projects' hour, comes back, and tries the repair", () => {
    expect(stepProblems(walk.steps)).toEqual([])
    const kinds = walk.steps.map((s) => s.action.kind)
    expect(kinds.filter((k) => k === "jump")).toHaveLength(1)
    expect(kinds.indexOf("jump")).toBeLessThan(kinds.indexOf("dwell"))
    expect(kinds.indexOf("dwell")).toBeLessThan(kinds.indexOf("resume"))
    // Over an hour, the usual length the sample gives My projects.
    const jump = walk.steps.find((s) => s.action.kind === "jump")
    expect(jump?.action).toEqual({ kind: "jump", minutes: 120 })
    // The record read before the jump and after the repair.
    const reads = walk.steps.filter((s) => (s.reads?.length ?? 0) > 0)
    expect(reads.at(0)?.label).toBe("Clock's guess at 9:30")
    expect(reads.at(-1)?.label).toBe("Timesheet after the repair")
    expect(wantsEvidence(walk.steps)).toBe(true)
    // Clock's gap deck, due once the jump passes its moment, is put off
    // before the Timesheet tap it would cover, and only if it came.
    const labels = walk.steps.map((s) => s.label)
    const deck = walk.steps.find(
      (s) => s.action.kind === "tap" && s.action.optional === true
    )
    expect(deck?.label).toBe("The gap deck, put off if it came")
    // Then the Saved notice over Timesheet, closed (WALK16).
    expect(labels.indexOf("The gap deck, put off if it came")).toBe(
      labels.indexOf("Timesheet after the jump") - 3
    )
  })

  it("looks only for words Clock's screens say", () => {
    const literals = literalsOf([
      "apps/www/src/lib/clock/words.ts",
      "apps/www/src/lib/clock/mode-seed.ts",
      // The notice's own close (WALK16).
      "packages/ui/shared/src/components/ui/notice/index.tsx",
    ])
    for (const text of selectorTexts(walk))
      expect(literals, text).toContain(text)
  })

  it("leaves the walks Snips Capture publishes as they were: no evidence asked of them", () => {
    const morning = clock.walk(
      clock.sample.parse(
        JSON.parse(repoFile("apps/www/tests/walk/clock-morning.json"))
      )
    )
    expect(wantsEvidence(morning.steps)).toBe(false)
    expect(wantsEvidence(jobs.walk(sample).steps)).toBe(false)
  })

  it("lets a step wait longer for what it waits for, up to its bound, and only for something (WALK14)", () => {
    const waits = (waitMs: number, until?: string): Step => ({
      label: "Waits",
      action: { kind: "dwell", ms: 1 },
      holdMs: 1000,
      waitMs,
      ...(until === undefined ? {} : { until }),
    })
    expect(stepProblems([open, waits(75_000, "time")])).toEqual([])
    expect(untilMsOf(waits(75_000, "time"))).toBe(75_000)
    expect(untilMsOf(open)).toBe(20_000)
    expect(stepProblems([open, waits(WAIT_MAX_MS + 1, "time")])).toEqual([
      "Waits: it waits a whole number of ms, up to 120000",
    ])
    expect(stepProblems([open, waits(0, "time")])).toEqual([
      "Waits: it waits a whole number of ms, up to 120000",
    ])
    expect(stepProblems([open, waits(5_000)])).toEqual([
      "Waits: it waits for nothing",
    ])
  })

  it("refuses a jump of no time, or of part of a minute, and a read of no key", () => {
    const jump = (minutes: number): Step => ({
      label: "Jumps",
      action: { kind: "jump", minutes },
      holdMs: 1000,
    })
    expect(stepProblems([open, jump(0)])).toEqual([
      "Jumps: it jumps a whole number of minutes ahead",
    ])
    expect(stepProblems([open, jump(1.5)])).toEqual([
      "Jumps: it jumps a whole number of minutes ahead",
    ])
    expect(stepProblems([{ ...open, reads: [" "] }])).toEqual([
      "Opens: it reads a key with no name",
    ])
  })

  it("sets the device's clock as toybox date takes it, in UTC", () => {
    expect(toyboxDate(Date.UTC(2026, 10, 2, 9, 30, 0))).toBe("110209302026.00")
    expect(toyboxDate(Date.UTC(2026, 10, 2, 11, 31, 7))).toBe("110211312026.07")
  })
})

describe("the APK stage's device (C2426)", () => {
  const PKG = "dev.paulgsc.someui"
  /** What the device says is resumed: the app, or the launcher once Home took. */
  const resumedLine = (pkg: string): string =>
    `  topResumedActivity=ActivityRecord{1a2b u0 ${pkg}/.MainActivity t12}\n  mResumedActivity: ActivityRecord{1a2b u0 ${pkg}/.MainActivity t12}\n`
  /**
   * A device whose clock `date -u` sets, `drift` seconds off what was asked,
   * and whose launcher is resumed `leavesAfter` asks after Home (never, at
   * Infinity); the page is seen again only once the app is brought back.
   */
  const fake = (
    start: number,
    drift = 0,
    leavesAfter = 2,
    /** Where the page is once the app is brought back; where it was, by default. */
    landsOn?: string
  ): {
    device: ReturnType<typeof apkDevice>
    said: Array<string>
    waits: Array<string>
  } => {
    const said: Array<string> = []
    const waits: Array<string> = []
    let clock = start
    let homeAt: number | null = null
    let front = true
    let at = "https://localhost/clock"
    const device = apkDevice(PKG, {
      shell: (command) => {
        said.push(command)
        if (command === "date +%s") return Promise.resolve(`${String(clock)}\n`)
        const set =
          /^date -u (\d{2})(\d{2})(\d{2})(\d{2})(\d{4})\.(\d{2})$/.exec(command)
        if (set) {
          const [, mo, d, h, mi, y, sec] = set.map(Number)
          clock = Date.UTC(y ?? 0, (mo ?? 1) - 1, d, h, mi, sec) / 1000 + drift
        }
        if (command === "input keyevent KEYCODE_HOME") homeAt = said.length
        if (command === RESUMED_COMMAND) {
          const asks = said.filter((c) => c === RESUMED_COMMAND).length
          if (homeAt !== null && asks >= leavesAfter) front = false
          return Promise.resolve(
            resumedLine(front ? PKG : "com.android.launcher3")
          )
        }
        if (command === launcherCommand(PKG)) {
          front = true
          if (landsOn !== undefined) at = landsOn
          // What `am start` prints when the app was running: a success.
          return Promise.resolve(
            "Starting: Intent { act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] cmp=dev.paulgsc.someui/.MainActivity }\nWarning: Activity not started, its current task has been brought to the front\n"
          )
        }
        return Promise.resolve("")
      },
      waitVisible: () => {
        waits.push("visible")
        return front
          ? Promise.resolve()
          : Promise.reject(new Error("never seen"))
      },
      sleep: (ms) => {
        waits.push(`sleep ${String(ms)}`)
        return Promise.resolve()
      },
      where: () => Promise.resolve(at),
      control: (path) => {
        said.push(`control ${path}`)
        return Promise.resolve()
      },
    })
    return { device, said, waits }
  }
  const nine30 = Date.UTC(2026, 10, 2, 9, 30, 0) / 1000

  it("jumps by reading the clock, setting it in UTC as toybox takes it, and reading it back", async () => {
    const { device, said } = fake(nine30)
    await device.jump(120)
    expect(said).toEqual(["date +%s", "date -u 110211302026.00", "date +%s"])
    expect(await device.wallClock()).toBe(Date.UTC(2026, 10, 2, 11, 30, 0))
  })

  it("refuses a jump the device's clock does not show, and a clock it can't read", async () => {
    await expect(fake(nine30, 600).device.jump(120)).rejects.toThrow(
      /not the 2026-11-02T11:30:00.000Z it was set to/
    )
    const unreadable = apkDevice("p", {
      shell: () => Promise.resolve("date: not found"),
      waitVisible: () => Promise.resolve(),
      sleep: () => Promise.resolve(),
      where: () => Promise.resolve("/"),
      control: () => Promise.resolve(),
    })
    await expect(unreadable.jump(1)).rejects.toThrow(/clock read as/)
  })

  it("reads which activity is resumed, on older and newer images, by its package", () => {
    expect(resumedIs(resumedLine(PKG), PKG)).toBe(true)
    expect(resumedIs(resumedLine("com.android.launcher3"), PKG)).toBe(false)
    expect(
      resumedIs(
        `  mResumedActivity: ActivityRecord{9 u0 ${PKG}/.MainActivity t3}`,
        PKG
      )
    ).toBe(true)
    // Another package whose name starts with ours is not ours.
    expect(resumedIs(resumedLine(`${PKG}.other`), PKG)).toBe(false)
    expect(resumedIs("", PKG)).toBe(false)
  })

  it("resumes by Home, asking the device until the launcher is on top, then the launcher's intent, the page seen again", async () => {
    const { device, said, waits } = fake(nine30)
    await device.resume()
    expect(said).toEqual([
      "input keyevent KEYCODE_HOME",
      RESUMED_COMMAND,
      RESUMED_COMMAND,
      "am start -n dev.paulgsc.someui/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER",
    ])
    // One pause between the asks, and the page-side wait only after the relaunch.
    expect(waits).toEqual(["sleep 250", "visible", "sleep 1000"])
  })

  it("WALK12: fails a resume that comes back on another page, as a wing's icon would land", async () => {
    const { device } = fake(nine30, 0, 2, "https://localhost/cast")
    await expect(device.resume()).rejects.toThrow(
      "the app came back on /cast, not /clock"
    )
    // Only the path tells pages apart: a query or hash the page rewrites is the same page.
    await expect(
      fake(nine30, 0, 2, "https://localhost/clock?day=1036#top").device.resume()
    ).resolves.toBeUndefined()
  })

  it.each([
    "Error: Activity class {dev.paulgsc.someui/dev.paulgsc.someui.MainActivity} does not exist.",
    "Exception occurred while executing 'start':\njava.lang.SecurityException: Permission Denial",
  ])(
    "WALK12: names an icon that did not start the app, before waiting for it: %s",
    async (refusal) => {
      const device = apkDevice(PKG, {
        shell: (command) =>
          Promise.resolve(
            command === RESUMED_COMMAND
              ? ""
              : command === launcherCommand(PKG)
                ? `Starting: Intent { ... }\n${refusal}\n`
                : ""
          ),
        waitVisible: () => Promise.reject(new Error("waited")),
        sleep: () => Promise.resolve(),
        where: () => Promise.resolve("https://localhost/clock"),
        control: () => Promise.resolve(),
      })
      await expect(device.resume()).rejects.toThrow(
        /the app's icon did not start it: Starting/
      )
    }
  )

  it("sets the clock while the app is away, between Home and the icon, forward only (C2428)", async () => {
    const { device, said } = fake(nine30)
    await device.resume(Date.UTC(2026, 10, 2, 11, 30, 0))
    expect(said).toEqual([
      "input keyevent KEYCODE_HOME",
      RESUMED_COMMAND,
      RESUMED_COMMAND,
      "date +%s",
      "date -u 110211302026.00",
      "date +%s",
      launcherCommand(PKG),
    ])
    const back = fake(nine30)
    await expect(
      back.device.resume(Date.UTC(2026, 10, 2, 9, 0, 0))
    ).rejects.toThrow(/would go back/)
    expect(back.said).not.toContain(launcherCommand(PKG))
  })

  it("takes the phone off the home network and back by the stand-in home's controls (C2428)", async () => {
    const { device, said } = fake(nine30)
    await device.network("away")
    await device.network("home")
    expect(said).toEqual(["control /away", "control /calm"])
  })

  it("fails a resume whose Home never took, within its bound, before bringing anything back", async () => {
    const { device, said, waits } = fake(nine30, 0, Infinity)
    await expect(device.resume()).rejects.toThrow(
      "the app was still the resumed activity 15 s after Home"
    )
    expect(said).not.toContain(launcherCommand(PKG))
    expect(waits).not.toContain("visible")
    // 15 s at a quarter second: bounded, never a page-side wait.
    expect(said.filter((c) => c === RESUMED_COMMAND)).toHaveLength(61)
  })
})

describe("Clock's whole day (C2428)", () => {
  const sample = clockDay.sample.parse(
    JSON.parse(repoFile("apps/www/tests/walk/clock-day.json"))
  )
  const walk = clockDay.walk(sample)
  const words = WalkthroughSchema.parse(
    JSON.parse(repoFile("apps/www/tests/walk/clock-day-walkthrough.json"))
  )
  /** Each step's time on the device: the sample's start, then each arrival's. */
  const times = walk.steps.reduce<Array<string>>((out, st) => {
    const at =
      st.action.kind === "resume" && st.action.at !== undefined
        ? st.action.at
        : (out.at(-1) ?? sample.start)
    return [...out, at]
  }, [])
  const hhmm = (iso: string): string => iso.slice(11, 16)

  it("walks the day forward to the times it names, never adding real time, and plays the sample's car", () => {
    expect(stepProblems(walk.steps)).toEqual([])
    expect(walk.car).toEqual(sample.car)
    expect(walk.storage).toEqual(sample.storage)
    expect(wantsEvidence(walk.steps)).toBe(true)
    // Every move of the clock is to a set time while the app is away.
    expect(walk.steps.some((st) => st.action.kind === "jump")).toBe(false)
    const arrivals = walk.steps.flatMap((st, i) =>
      st.action.kind === "resume" ? [{ st, at: times[i] ?? "" }] : []
    )
    expect(
      arrivals.every(
        ({ st }) => st.action.kind === "resume" && st.action.at !== undefined
      )
    ).toBe(true)
    // Each later than the last, on the sample's day, to past 23:00.
    arrivals.forEach(({ at }, i) => {
      expect(at.slice(0, 10)).toBe(sample.start.slice(0, 10))
      expect(Date.parse(at)).toBeGreaterThan(
        Date.parse(arrivals[i - 1]?.at ?? sample.start)
      )
    })
    expect(hhmm(arrivals.at(-1)?.at ?? "")).toBe("23:10")
    // Each arrival's label names the time it sets.
    for (const { st, at } of arrivals)
      expect(st.label.startsWith(`${hhmm(at)},`), st.label).toBe(true)
  })

  it("says the car is mocked on every step in a car stretch and on the arrival that reads one ended, and the home network from leaving to coming home", () => {
    const inCar = (at: string): boolean =>
      sample.car.some(
        (c) =>
          Date.parse(c.from) <= Date.parse(at) &&
          Date.parse(at) < Date.parse(c.until)
      )
    let away = false
    let lastArrival = sample.start
    let endedRead = false
    walk.steps.forEach((st, i) => {
      const at = times[i] ?? ""
      if (st.action.kind === "network" && st.action.at === "away") away = true
      if (st.action.kind === "resume") {
        endedRead = sample.car.some(
          (c) =>
            Date.parse(c.until) > Date.parse(lastArrival) &&
            Date.parse(c.until) <= Date.parse(at)
        )
        lastArrival = at
      } else if (
        // The arrival's own steps rest on its read: the face catching up, the deck.
        !st.label.includes("gap deck") &&
        !st.label.includes("the face catches up")
      )
        endedRead = false
      const said = st.mocked ?? []
      expect(said.includes(MOCKED.car), st.label).toBe(inCar(at) || endedRead)
      expect(said.includes(MOCKED.home), st.label).toBe(away)
      if (st.action.kind === "network" && st.action.at === "home") away = false
    })
  })

  it("looks only for words Clock's screens say", () => {
    const literals = literalsOf([
      "apps/www/src/lib/clock/words.ts",
      "apps/www/src/lib/clock/mode-seed.ts",
      // The notice's own close (WALK16).
      "packages/ui/shared/src/components/ui/notice/index.tsx",
    ])
    // Times of day are Clock's timeOfDay, not a word of its table: Now
    // writes them after its own "Now · ".
    const nowAt = /^Now · \d{1,2}:\d\d [AP]M$/
    for (const text of selectorTexts(walk).filter((t) => !nowAt.test(t)))
      expect(literals, text).toContain(text)
    expect(selectorTexts(walk).some((t) => nowAt.test(t))).toBe(true)
    expect(literals).toContain("Now · ${at}")
  })

  it("WALK16: closes the Saved notice, after photographing what it covers, before the first tap after every save and before every tap on Timesheet's button", () => {
    const jump = clockJump.walk(
      clockJump.sample.parse(
        JSON.parse(repoFile("apps/www/tests/walk/clock-projects.json"))
      )
    )
    /** Whether the steps just before `i` photograph the notice, then close it. */
    const closedBefore = (steps: ReadonlyArray<Step>, i: number): void => {
      expect(steps[i - 1]?.action, steps[i]?.label).toEqual({
        kind: "tap",
        target: NOTICE_CLOSE,
        optional: true,
      })
      expect(steps[i - 2]?.action.kind, steps[i]?.label).toBe("dwell")
      expect(steps[i - 2]?.label, steps[i]?.label).toContain("Saved notice")
    }
    /** A step whose tap saves, and so leaves Clock's notice up. */
    const saves = (st: Step): boolean =>
      st.action.kind === "tap" && /saved$|^Save |started now$/.test(st.label)
    for (const steps of [walk.steps, jump.steps]) {
      const saved = steps.flatMap((st, i) => (saves(st) ? [i] : []))
      expect(saved.length).toBeGreaterThan(1)
      // The first tap after a save, before the phone is put away, is the close.
      for (const i of saved) {
        const rest = steps.slice(i + 1)
        const away = rest.findIndex((st) => st.action.kind === "resume")
        const tap = rest
          .slice(0, away === -1 ? undefined : away)
          .findIndex((st) => st.action.kind === "tap")
        // The close stands just before the tap it clears.
        if (tap !== -1) closedBefore(steps, i + 1 + tap + 1)
      }
      const taps = steps.flatMap((st, i) =>
        st.action.kind === "tap" && st.action.target === TIMESHEET_BUTTON
          ? [i]
          : []
      )
      expect(taps.length).toBeGreaterThan(0)
      for (const i of taps) closedBefore(steps, i)
    }
    // The close's selector is the Notice's own markup.
    const notice = repoFile(
      "packages/ui/shared/src/components/ui/notice/index.tsx"
    )
    expect(notice).toContain("data-notice-plane")
    expect(notice).toContain('aria-label="Dismiss"')
  })

  it("WALK14: waits after every arrival, past a minute's tick, for Clock's face to say the time it came back to, before anything reads the guess", () => {
    walk.steps.forEach((st, i) => {
      if (st.action.kind !== "resume") return
      const next = walk.steps[i + 1]
      const at = times[i] ?? ""
      // The arrival's minute, or the next, where an earlier-aimed tick lands.
      expect(next?.until, st.label).toBe(
        `time:has-text("Now · ${faceTime(hhmm(at))}"), time:has-text("Now · ${faceTime(hhmm(at), 1)}")`
      )
      expect(next?.waitMs ?? 0, st.label).toBeGreaterThan(60_000)
    })
    expect(faceTime("07:50")).toBe("7:50 AM")
    expect(faceTime("12:20")).toBe("12:20 PM")
    expect(faceTime("23:10")).toBe("11:10 PM")
    expect(faceTime("11:59", 1)).toBe("12:00 PM")
  })

  it("has the words for every screen, each saying what it rests on that is mocked, and each jump", () => {
    const made = {
      schema: "some-ui.walk/1" as const,
      app: "clock-day",
      version: "0.0.0",
      viewport: { width: 411, height: 731, scale: 2.625 },
      snips: walk.steps.map((st, i) => ({
        file: `snips/${String(i + 1).padStart(2, "0")}.png`,
        label: st.label,
        atMs: i * 1000,
      })),
      taps: [],
      lengthMs: walk.steps.length * 1000,
    }
    expect(walkthroughProblems(words, made)).toEqual([])
    walk.steps.forEach((st, i) => {
      const caption = words.fill.captions[i] ?? ""
      const said = st.mocked ?? []
      expect(caption.includes("mocked"), st.label).toBe(said.length > 0)
      expect(caption.includes("car"), st.label).toBe(said.includes(MOCKED.car))
      expect(caption.includes("home net"), st.label).toBe(
        said.includes(MOCKED.home)
      )
      // A start said "from" a time names it as the caption writes it.
      const from = /, from (\d\d:\d\d)/.exec(st.label)?.[1]
      if (from !== undefined)
        expect(caption, st.label).toContain(from.replace(/^0/, ""))
      if (st.action.kind === "resume") {
        // The time it lands on, as the caption writes it, and that it jumped.
        const shown = hhmm(times[i] ?? "").replace(/^0/, "")
        expect(caption, st.label).toContain(shown)
        expect(caption, st.label).toContain("jumped")
      }
    })
  })

  it("WALK13: sets a walk's own start before its app is installed, never hours back under a running page", () => {
    const script = repoFile("apps/mobile/walk/walk-apk.sh")
    const body = script.slice(script.indexOf("walk() {"))
    const before = body.indexOf(
      'if [ -n "$start" ] && ! adb shell date "$start"'
    )
    const install = body.indexOf("paired() { install")
    const after = body.indexOf('adb shell date "${start:-110209302026.00}"')
    expect(before).toBeGreaterThan(-1)
    expect(install).toBeGreaterThan(before)
    // And again once paired, back only the seconds pairing took.
    expect(after).toBeGreaterThan(install)
    // A walk with no start of its own (Snips Capture's) sets nothing before.
    expect(body).toContain("start=${5:-}")
  })

  it("starts the device's clock where its sample's day starts (walk-apk.sh's table)", () => {
    const row = repoFile("apps/mobile/walk/walk-apk.sh")
      .split("\n")
      .find((line) => line.trim().startsWith('"clock-day '))
    expect(row?.trim().replace(/"/g, "").split(" ")[3]).toBe(
      toyboxDate(Date.parse(sample.start))
    )
  })
})

describe("the car's stand-in (C2427)", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /** A page whose Capacitor arrives after the script, as the bridge sets it. */
  const page = (): {
    window: Record<string, unknown>
    kept: Map<string, string>
    passed: Array<string>
  } => {
    const kept = new Map<string, string>()
    const window: Record<string, unknown> = {
      localStorage: {
        getItem: (k: string): string | null => kept.get(k) ?? null,
        setItem: (k: string, v: string): void => {
          kept.set(k, v)
        },
      },
    }
    return { window, kept, passed: [] }
  }
  /** Capacitor's bridge, as the stand-in sees it. */
  type Bridge = {
    nativePromise?: (
      plugin: string,
      method: string,
      options?: unknown
    ) => Promise<unknown>
    nativeCallback?: (
      plugin: string,
      method: string,
      options?: unknown,
      cb?: (data: unknown) => void
    ) => string
  }
  const stretches = [
    { from: "2026-11-02T07:45:00.000Z", until: "2026-11-02T08:15:00.000Z" },
    { from: "2026-11-02T12:00:00.000Z", until: "2026-11-02T12:50:00.000Z" },
  ]

  it("answers CarLink under native.ts from the stretches by the wall clock, and passes every other plugin on", async () => {
    vi.useFakeTimers()
    const { window, kept, passed } = page()
    new Function("window", carScript(stretches))(window)
    // The bridge arrives after, and sets its native calls after that.
    const cap: Bridge = {}
    window["Capacitor"] = cap
    cap.nativePromise = (plugin: string, method: string): Promise<unknown> => {
      passed.push(`${plugin}.${method}`)
      return Promise.resolve("phone")
    }
    cap.nativeCallback = (): string => "phone-callback"
    const call = (
      plugin: string,
      method: string,
      options?: unknown
    ): Promise<unknown> => {
      if (cap.nativePromise === undefined) throw new Error("no bridge")
      return cap.nativePromise(plugin, method, options)
    }

    vi.setSystemTime(new Date("2026-11-02T07:50:00.000Z"))
    expect(await call("CarLink", "read")).toEqual({
      ended: [],
      open: Date.parse("2026-11-02T07:45:00.000Z"),
      lookAgainMs: null,
    })
    vi.setSystemTime(new Date("2026-11-02T12:20:00.000Z"))
    expect(await call("CarLink", "read")).toEqual({
      ended: [
        {
          from: Date.parse("2026-11-02T07:45:00.000Z"),
          until: Date.parse("2026-11-02T08:15:00.000Z"),
          unknown: false,
        },
      ],
      open: Date.parse("2026-11-02T12:00:00.000Z"),
      lookAgainMs: null,
    })
    await call("CarLink", "drained", {
      through: Date.parse("2026-11-02T08:15:00.000Z"),
    })
    vi.setSystemTime(new Date("2026-11-02T13:00:00.000Z"))
    expect(await call("CarLink", "read")).toEqual({
      ended: [
        {
          from: Date.parse("2026-11-02T12:00:00.000Z"),
          until: Date.parse("2026-11-02T12:50:00.000Z"),
          unknown: false,
        },
      ],
      open: null,
      lookAgainMs: null,
    })
    const callback = (plugin: string, method: string): string => {
      if (cap.nativeCallback === undefined) throw new Error("no bridge")
      return cap.nativeCallback(plugin, method)
    }
    expect(callback("CarLink", "addListener")).toBe("walk-car-addListener")
    expect(callback("Other", "addListener")).toBe("phone-callback")
    expect(await call("SQLite", "open")).toBe("phone")
    expect(passed).toEqual(["SQLite.open"])
    // Each CarLink call it answered, logged for evidence.json.
    const log = z
      .array(z.object({ method: z.string() }))
      .parse(JSON.parse(kept.get(CAR_MOCKED_KEY) ?? "[]"))
    expect(log.map((l) => l.method)).toEqual([
      "read",
      "read",
      "drained",
      "read",
      "addListener",
    ])
  })
  it("WALK15: tells its edge listeners each time a stretch opens or ends by the wall clock, and no one it let go", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-11-02T06:30:00.000Z"))
    const { window, kept } = page()
    new Function("window", carScript(stretches))(window)
    const cap: Bridge = {}
    window["Capacitor"] = cap
    cap.nativePromise = (): Promise<unknown> => Promise.resolve("phone")
    cap.nativeCallback = (): string => "phone-callback"
    const heard: Array<string> = []
    // As Capacitor's addListener calls it on Android.
    const id = cap.nativeCallback(
      "CarLink",
      "addListener",
      { eventName: "edge" },
      () => {
        heard.push(new Date().toISOString().slice(11, 16))
      }
    )
    await vi.advanceTimersByTimeAsync(EDGE_LOOK_MS * 3)
    expect(heard).toEqual([])
    // The app put away, the clock moved on, the page's timers run again.
    vi.setSystemTime(new Date("2026-11-02T07:50:00.000Z"))
    await vi.advanceTimersByTimeAsync(EDGE_LOOK_MS)
    expect(heard).toEqual(["07:50"])
    await vi.advanceTimersByTimeAsync(EDGE_LOOK_MS * 3)
    expect(heard).toEqual(["07:50"])
    vi.setSystemTime(new Date("2026-11-02T08:20:00.000Z"))
    await vi.advanceTimersByTimeAsync(EDGE_LOOK_MS)
    expect(heard).toEqual(["07:50", "08:20"])
    // As Capacitor's remove() calls it on Android: a callback, like addListener.
    cap.nativeCallback(
      "CarLink",
      "removeListener",
      { eventName: "edge", callbackId: id },
      () => undefined
    )
    vi.setSystemTime(new Date("2026-11-02T12:20:00.000Z"))
    await vi.advanceTimersByTimeAsync(EDGE_LOOK_MS)
    expect(heard).toEqual(["07:50", "08:20"])
    const log = z
      .array(z.object({ method: z.string() }))
      .parse(JSON.parse(kept.get(CAR_MOCKED_KEY) ?? "[]"))
    expect(log.map((l) => l.method)).toEqual([
      "addListener",
      "edge",
      "edge",
      "removeListener",
    ])
    vi.useRealTimers()
  })
})

describe("Rust Rounds' walk (#3476)", () => {
  const sample: unknown = JSON.parse(
    repoFile("apps/mobile/snips/sample-routes.json")
  )

  it("reads the snips' sample, opening its newest week's first ticket, and walks in order", () => {
    const walk = rustRounds.walk(rustRounds.sample.parse(sample))
    expect(walk.stage).toMatchObject({ kind: "apk", path: "/rust-rounds" })
    expect(stepProblems(walk.steps)).toEqual([])
    expect(walk.steps[0]?.until).toBe(
      `button:has-text("TB-101 · Print each queued label's address")`
    )
    expect(walk.steps[1]?.action).toEqual({
      kind: "tap",
      target: `button:has-text("TB-101 · Print each queued label's address")`,
    })
    expect(walk.steps.at(-1)?.until).toBe(`button:has-text("Send to home")`)
  })

  it("picks the first fork's first option not recommended, and refuses a fork with none", () => {
    const pickedIn = (value: unknown): unknown =>
      rustRounds
        .walk(rustRounds.sample.parse(value))
        .steps.find((s) => s.label === "An option picked")?.action
    expect(pickedIn(sample)).toEqual({
      kind: "tap",
      target: '[role="group"] >> nth=0 >> button[aria-pressed] >> nth=1',
    })
    // The sample with its first fork's options given `recommended` in turn.
    // `undefined` leaves the option saying nothing of it.
    const recommending = (
      flags: ReadonlyArray<boolean | undefined>
    ): unknown => {
      const copy = SampleRoutes.parse(structuredClone(sample))
      const route = copy.routes[WEEK_ROUTE]!
      const body = WeekBody.parse(route.body)
      const fork = body.week.tickets[0]!.forks[0]!
      fork.options = flags.map((recommended, i) => {
        const { recommended: _said, ...option } = fork.options[i] ?? {}
        return recommended === undefined ? option : { ...option, recommended }
      })
      copy.routes[WEEK_ROUTE] = { ...route, body }
      return copy
    }
    expect(pickedIn(recommending([false, true, false]))).toEqual({
      kind: "tap",
      target: '[role="group"] >> nth=0 >> button[aria-pressed] >> nth=0',
    })
    const refused = (value: unknown): ReadonlyArray<string> => {
      const read = rustRounds.sample.safeParse(value)
      return read.success ? [] : read.error.issues.map((i) => i.message)
    }
    expect(refused(recommending([true, true, true]))).toEqual([
      "TB-101's first fork has no option but the recommended",
    ])
    // An option that says nothing of it never passes for "not recommended".
    expect(refused(recommending([true, undefined, false]))).not.toEqual([])
  })

  it("looks only for words the week's screens say", () => {
    const literals = literalsOf([
      "packages/ui/rust-rounds/src/lib/week-play/words.ts",
    ])
    const read = rustRounds.sample.parse(sample)
    const said = selectorTexts(rustRounds.walk(read))
      // The sample's own words (a ticket, an exercise).
      .filter(
        (text) =>
          text !== `${read.ticket.id} · ${read.ticket.title}` &&
          text !== read.ticket.academy[0]?.title
      )
    expect(said.length).toBeGreaterThan(5)
    for (const text of said) {
      expect(
        // A quoted `text="…"` is matched whole on screen, so whole here.
        /^".*"$/.test(text)
          ? literals.includes(text.slice(1, -1))
          : literals.some((l) => l.includes(text)),
        text
      ).toBe(true)
    }
  })

  it("refuses a sample that serves no week", () => {
    expect(
      rustRounds.sample.safeParse({
        schema: "some-ui.stub-sample/snips/1",
        routes: { "GET /api/v1/rust-weeks": { body: { weeks: [] } } },
      }).success
    ).toBe(false)
  })
})

describe("Studio › Renders' walk (#3476)", () => {
  const sample: unknown = JSON.parse(
    repoFile("apps/mobile/snips/sample-routes.json")
  )
  const RENDERS = "GET /api/v1/renders"

  it("reads the snips' sample: the essay at the oven, the one in line, down to Coming, then Run it again", () => {
    const walk = renders.walk(renders.sample.parse(sample))
    expect(walk.app).toBe("renders")
    expect(walk.stage).toMatchObject({ kind: "apk", path: "/journal/renders" })
    expect(stepProblems(walk.steps)).toEqual([])
    const again =
      'a[href$="/journal/renders/cards-essay/rust-scratchpad-2026-10-29"]'
    expect(walk.steps.map((s) => [s.action, s.until])).toEqual([
      [{ kind: "open" }, 'a[href$="/journal/cards/render-lane-2026-11-01"]'],
      [
        {
          kind: "scroll",
          target: 'a[href$="/journal/cards/take-conveyor-2026-11-01"]',
        },
        'a[href$="/journal/cards/take-conveyor-2026-11-01"] >> text=In line',
      ],
      [
        { kind: "scroll", target: 'h2:has-text("Coming")' },
        'h2:has-text("Coming")',
      ],
      // Scrolled to right before it is tapped, so the tap's place is read in view.
      [{ kind: "scroll", target: again }, again],
      [{ kind: "tap", target: again }, 'h1:has-text("Run it again")'],
    ])
  })

  it("looks only for words the board and Run it again say", () => {
    const literals = literalsOf([
      "apps/www/src/lib/renders/words.ts",
      "apps/www/src/lib/renders/conveyor.ts",
      "apps/www/src/lib/renders/again/words.ts",
    ])
    const said = selectorTexts(renders.walk(renders.sample.parse(sample)))
    expect(said).toContain("In line")
    expect(said).toContain("Coming")
    for (const text of said) expect(literals, text).toContain(text)
  })

  it("refuses a board it can't walk: no essay at the oven, in line or that couldn't finish, nothing coming, or a row that opens no page", () => {
    const board = (
      change: (body: Record<string, unknown>) => void
    ): unknown => {
      const copy = SampleRoutes.parse(structuredClone(sample))
      const route = copy.routes[RENDERS]!
      const body = z.looseObject({}).parse(route.body)
      change(body)
      copy.routes[RENDERS] = { ...route, body }
      return copy
    }
    for (const changed of [
      board((b) => (b.now = null)),
      board((b) => (b.waiting = [])),
      board((b) => (b.failed = [])),
      board((b) => (b.coming = [])),
      // A preview has no Run it again page, and a key with no day no essay page.
      board((b) => (b.failed = [{ feed: "preview", key: "promo-1", at: 1 }])),
      board(
        (b) =>
          (b.waiting = [{ feed: "cards-essay", key: "take-conveyor", at: 1 }])
      ),
    ]) {
      expect(renders.sample.safeParse(changed).success).toBe(false)
    }
  })
})

describe("the APK stage's places (WALK1)", () => {
  it("puts a page's point where it lands on the whole screen", () => {
    // A 1080×1920 screen, its WebView below a 63 px status bar, 411 CSS px wide.
    const { viewport, place } = screenPlace(
      { x: 0, y: 63, width: 1080, height: 1857 },
      411.4285,
      { width: 1080, height: 1920 }
    )
    expect(viewport.scale).toBeCloseTo(2.625, 3)
    expect(viewport.width * viewport.scale).toBeCloseTo(1080, 6)
    expect(viewport.height * viewport.scale).toBeCloseTo(1920, 6)
    const at = place(100, 200)
    // In snip px: 100 × 2.625 across; 63 + 200 × 2.625 down.
    expect(at.x * viewport.scale).toBeCloseTo(262.5, 3)
    expect(at.y * viewport.scale).toBeCloseTo(588, 3)
  })

  it("finds the app's WebView in a uiautomator dump", () => {
    const xml =
      '<hierarchy><node class="android.widget.FrameLayout" package="dev.paulgsc.someui" bounds="[0,0][1080,1920]">' +
      '<node class="android.webkit.WebView" package="other.app" bounds="[0,0][10,10]" />' +
      '<node index="0" class="android.webkit.WebView" package="dev.paulgsc.someui" bounds="[0,63][1080,1794]" />' +
      "</node></hierarchy>"
    expect(webviewBounds(xml, "dev.paulgsc.someui")).toEqual({
      x: 0,
      y: 63,
      width: 1080,
      height: 1731,
    })
    expect(() => webviewBounds("<hierarchy/>", "dev.paulgsc.someui")).toThrow(
      "the app's WebView is not on screen"
    )
  })

  it("refuses a WebView with no width", () => {
    expect(() =>
      screenPlace({ x: 0, y: 0, width: 0, height: 0 }, 400, {
        width: 1080,
        height: 1920,
      })
    ).toThrow("the WebView has no width")
  })

  it("reads the installed version, or says the app is not installed", () => {
    expect(
      versionOf(
        "    versionCode=7 minSdk=24\n    versionName=0.0.7+snips.abc\n"
      )
    ).toBe("0.0.7+snips.abc")
    expect(() => versionOf("Unable to find package")).toThrow(
      "the app is not installed"
    )
  })
})

/** A screen's dump holding the app's WebView at `bounds`. */
const dumpWith = (bounds: string): string =>
  `<hierarchy><node class="android.webkit.WebView" package="dev.paulgsc.someui" bounds="${bounds}" /></hierarchy>`

/**
 * The looks a stage takes, in turn, the last repeated, on a clock that each
 * look and each wait moves on: Snips Capture run 45321427650's Jobs walk
 * read its one dump while the app stalled as accessibility came on (#3489).
 */
function looking(looks: ReadonlyArray<PlaceRead | "hangs">): {
  read: () => Promise<PlaceRead>
  wait: Parameters<typeof placeWhenLaidOut>[3]
  taken: () => number
  now: () => number
} {
  let t = 0
  let i = 0
  /** A look that never ends: a `uiautomator dump` the device never answers. */
  const hung = new Promise<PlaceRead>(() => undefined)
  return {
    read: (): Promise<PlaceRead> => {
      const look = looks[Math.min(i, looks.length - 1)]!
      i += 1
      if (look === "hangs") return hung
      t += 1_000
      return Promise.resolve(look)
    },
    wait: {
      ms: 15_000,
      everyMs: 500,
      lookMs: 5_000,
      now: () => t,
      sleep: (ms): Promise<void> => {
        t += ms
        return Promise.resolve()
      },
      limit: <T>(p: Promise<T>, ms: number): Promise<T> => {
        if (p !== hung) return p
        t += ms
        return Promise.reject(
          new Error(`it took longer than ${String(ms / 1000)} s`)
        )
      },
    },
    taken: () => i,
    now: () => t,
  }
}

const LAID: PlaceRead = {
  dump: dumpWith("[0,63][1080,1794]"),
  innerWidth: 411,
  pixelRatio: 2.625,
}
const SCREEN = { width: 1080, height: 1920 }

describe("the APK stage reads the WebView once it is laid out (WALK9, #3489)", () => {
  const read = (
    stage: ReturnType<typeof looking>
  ): ReturnType<typeof placeWhenLaidOut> =>
    placeWhenLaidOut(stage.read, "dev.paulgsc.someui", SCREEN, stage.wait)

  it("looks again past a dump read before the WebView's node was laid out, and past a page read mid-layout", async () => {
    for (const early of [
      { ...LAID, dump: dumpWith("[0,0][0,0]") },
      { ...LAID, innerWidth: 0 },
      { ...LAID, innerWidth: Number.NaN },
      { ...LAID, pixelRatio: Number.NaN },
      // Any width would agree with an infinite ratio.
      { ...LAID, pixelRatio: Number.POSITIVE_INFINITY },
      { ...LAID, dump: "<hierarchy/>" },
      // A node with width, not yet the page's: 1080 / 980 is not 2.625.
      { ...LAID, innerWidth: 980 },
    ]) {
      const stage = looking([early, early, LAID])
      const { viewport } = await read(stage)
      expect(viewport.scale).toBeCloseTo(1080 / 411)
      // Two early looks, then two laid out that agree.
      expect(stage.taken()).toBe(4)
    }
  })

  it("waits for the WebView's box to hold still, its top settled with the insets", async () => {
    // The whole box lower, its height the same: only its top tells.
    const moving = { ...LAID, dump: dumpWith("[0,300][1080,2031]") }
    const stage = looking([moving, LAID])
    const { place } = await read(stage)
    expect(place(0, 0).y).toBeCloseTo(63 / (1080 / 411))
    expect(stage.taken()).toBe(3)
  })

  it("counts a look that throws as one that saw nothing", async () => {
    const stage = looking([LAID])
    let first = true
    const failing = {
      ...stage,
      read: (): Promise<PlaceRead> => {
        if (first) {
          first = false
          return Promise.reject(new Error("Execution context was destroyed"))
        }
        return stage.read()
      },
    }
    await read(failing)
    expect(stage.taken()).toBe(2)
  })

  it("reads once two looks in a row agree, never two with one not laid out between", async () => {
    const stage = looking([LAID])
    await read(stage)
    expect(stage.taken()).toBe(2)
    const broken = looking([
      LAID,
      { ...LAID, dump: dumpWith("[0,0][0,0]") },
      LAID,
      LAID,
    ])
    await read(broken)
    expect(broken.taken()).toBe(4)
  })

  it("gives up past its bound, naming the read with no width and keeping the dump", async () => {
    const zero = dumpWith("[0,0][0,0]")
    const stage = looking([{ ...LAID, dump: zero }])
    const failed = await read(stage).catch((e: unknown) => e)
    expect(failed).toBeInstanceOf(WebViewNotLaidOut)
    if (!(failed instanceof WebViewNotLaidOut)) return
    expect(failed.message).toBe(
      "the WebView was never laid out: the app's WebView is 0 px wide in the screen's dump"
    )
    expect(failed.dump).toBe(zero)
    // Each look 1 s and each wait 0.5 s: the 11th starts at 15 s, the last
    // one that may, and none starts after.
    expect(stage.taken()).toBe(11)
    expect(stage.now()).toBeLessThanOrEqual(15_000 + 5_000)
  })

  it("cuts a look that never ends at its own bound, and still gives up within the wait and one look", async () => {
    const zero = dumpWith("[0,0][0,0]")
    // A look that hangs between two that agree: it saw nothing, so the two
    // around it are not two in a row.
    const between = looking([LAID, "hangs", LAID, LAID])
    await read(between)
    expect(between.taken()).toBe(4)
    const stuck = looking([{ ...LAID, dump: zero }, "hangs"])
    const failed = await read(stuck).catch((e: unknown) => e)
    expect(failed).toMatchObject({
      message:
        "the WebView was never laid out: the look failed: it took longer than 5 s",
      dump: zero,
    })
    expect(stuck.now()).toBeLessThanOrEqual(15_000 + 5_000)
  })

  it("says whether the box was still moving or laid out only on the last look", async () => {
    const lower = { ...LAID, dump: dumpWith("[0,300][1080,2031]") }
    const moving = looking(
      Array.from({ length: 11 }, (_, i) => (i % 2 === 0 ? LAID : lower))
    )
    expect(await read(moving).catch((e: unknown) => e)).toMatchObject({
      message:
        "the WebView was never laid out: the WebView's box was still moving",
    })
    const zero = { ...LAID, dump: dumpWith("[0,0][0,0]") }
    const late = looking([...Array.from({ length: 10 }, () => zero), LAID])
    expect(await read(late).catch((e: unknown) => e)).toMatchObject({
      message:
        "the WebView was never laid out: the WebView was laid out only on the last look",
    })
  })

  it("gives each look its own file, its dump ended by the device before the look's own bound", () => {
    expect(lookCommand(1, 5_000)).toBe(
      "timeout 4 uiautomator dump /sdcard/walk-ui-1.xml >/dev/null && cat /sdcard/walk-ui-1.xml; rm -f /sdcard/walk-ui-1.xml"
    )
    // A late look's rm or dump never names a later look's file.
    const files = (n: number): Array<string> =>
      lookCommand(n, 5_000).match(/\/sdcard\/\S+\.xml/g) ?? []
    expect(new Set(files(2))).toEqual(new Set(["/sdcard/walk-ui-2.xml"]))
    expect(files(2).some((f) => files(3).includes(f))).toBe(false)
    for (const lookMs of [2_000, 5_000, 12_000]) {
      const seconds = Number(
        /^timeout (\d+) /.exec(lookCommand(1, lookMs))?.[1]
      )
      expect(seconds * 1000).toBeLessThan(lookMs)
    }
  })

  it("keeps the last screen's dump, not the error a failed dump reads back", async () => {
    const zero = dumpWith("[0,0][0,0]")
    const stage = looking([
      { ...LAID, dump: zero },
      {
        ...LAID,
        dump: "cat: /sdcard/walk-ui-2.xml: No such file or directory",
      },
    ])
    const failed = await read(stage).catch((e: unknown) => e)
    expect(failed).toMatchObject({
      message:
        "the WebView was never laid out: the app's WebView is not on screen",
      dump: zero,
    })
  })

  it("keeps the last dump a look read when the last look throws", async () => {
    const zero = dumpWith("[0,0][0,0]")
    const stage = looking([{ ...LAID, dump: zero }])
    let looks = 0
    const failing = {
      ...stage,
      read: (): Promise<PlaceRead> => {
        looks += 1
        return looks === 1
          ? stage.read()
          : stage.read().then(() => Promise.reject(new Error("gone")))
      },
    }
    const failed = await read(failing).catch((e: unknown) => e)
    expect(failed).toMatchObject({
      message: "the WebView was never laid out: the look failed: gone",
      dump: zero,
    })
  })
})

describe("the walk's microphone (WALK3)", () => {
  it("murmurs a mono 16 kHz WAV, the same bytes every time", () => {
    const wav = murmurWav(2)
    expect(wav.subarray(0, 4).toString("ascii")).toBe("RIFF")
    expect(wav.subarray(8, 12).toString("ascii")).toBe("WAVE")
    expect(wav.readUInt16LE(22)).toBe(1)
    expect(wav.readUInt32LE(24)).toBe(16_000)
    expect(wav.readUInt32LE(40)).toBe(2 * 16_000 * 2)
    expect(wav.equals(murmurWav(2))).toBe(true)
    // Not silence: something for a level meter to show.
    let loudest = 0
    for (let i = 44; i < wav.length; i += 2) {
      loudest = Math.max(loudest, Math.abs(wav.readInt16LE(i)))
    }
    expect(loudest).toBeGreaterThan(5_000)
  })

  it("refuses a murmur of no time or over a minute", () => {
    expect(() => murmurWav(0)).toThrow()
    expect(() => murmurWav(61)).toThrow()
  })

  it("answers audio getUserMedia with the clip, and passes the rest on", () => {
    const script = microphoneScript({ kind: "murmur", seconds: 1 })
    expect(script).toContain(
      clipOf({ kind: "murmur", seconds: 1 }).toString("base64")
    )
    expect(script).toContain(
      "if (!constraints || !constraints.audio || constraints.video) return own(constraints)"
    )
  })
})

/** What Site Assets' dashboards job writes for the walks (`motion dashboards-sample`). */
const HOME_SAMPLE = {
  schema: "some-ui.walk-sample/home-dashboards/2",
  version: "0.0.0+4b98b6f2d410",
  origin: "http://127.0.0.1:3000",
  to: "2026-11-16T00:00:00Z",
  days: 7,
}

describe("a Grafana walk's screen, as its pictures make it (WALK10, #3499)", () => {
  const stage = { width: 1440, height: 1600 }

  it("is as tall as the tallest row it shot, never the height the stage grew to", () => {
    const screen = walkScreen(stage)
    // The call dashboard's essay rows, as Snips Capture run 45368180054 shot them.
    for (const height of [498, 497.2, 346]) screen.took({ height })
    expect(screen.viewport()).toEqual({ width: 1440, height: 498, scale: 1 })
  })

  it("is the stage's own screen for a walk of whole pages, or one that shot nothing", () => {
    const whole = walkScreen(stage)
    whole.took(undefined)
    whole.took({ height: 400 })
    expect(whole.viewport()).toEqual({ width: 1440, height: 1600, scale: 1 })
    expect(walkScreen(stage).viewport()).toEqual({
      width: 1440,
      height: 1600,
      scale: 1,
    })
  })
})

describe("the server's dashboards, on sample telemetry (#3401)", () => {
  it("reads the sample week, and refuses any other window", () => {
    expect(homeServer.sample.safeParse(HOME_SAMPLE).success).toBe(true)
    for (const bad of [
      { ...HOME_SAMPLE, to: "2026-11-23T00:00:00Z" },
      { ...HOME_SAMPLE, to: "2026-11-16T05:00:00Z" },
      { ...HOME_SAMPLE, days: 1 },
      { ...HOME_SAMPLE, origin: "file:///etc" },
      { ...HOME_SAMPLE, version: "" },
      { ...HOME_SAMPLE, schema: "some-ui.walk-sample/home-dashboards/1" },
      { ...HOME_SAMPLE, token: "x" },
    ]) {
      expect(homeServer.sample.safeParse(bad).success).toBe(false)
    }
  })

  it("opens each panel alone, over the sample's window, dark and in UTC", () => {
    const sample = homeServer.sample.parse(HOME_SAMPLE)
    const path = panelPath(
      { dashboard: "file-host-dashboard", id: 943, label: "Availability" },
      sample
    )
    const url = new URL(path, sample.origin)
    expect(url.pathname).toBe("/d-solo/file-host-dashboard/")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      orgId: "1",
      panelId: "943",
      from: String(Date.parse("2026-11-09T00:00:00Z")),
      to: String(Date.parse("2026-11-16T00:00:00Z")),
      theme: "dark",
      timezone: "utc",
    })
  })

  it("walks each grouping's two panels, each grouping's row, and the cores' one panel", () => {
    const sample = homeServer.sample.parse(HOME_SAMPLE)
    const server = homeServer.walk(sample)
    const rows = homeServerRows.walk(sample)
    const cores = homeCores.walk(sample)
    expect(server.stage).toMatchObject({
      kind: "grafana",
      version: "0.0.0+4b98b6f2d410",
    })
    expect(server.steps).toHaveLength(2 * SERVER_GROUPINGS.length)
    expect(stepProblems(server.steps)).toEqual([])
    expect(server.steps.slice(1).map((step) => step.action.kind)).toEqual(
      Array.from({ length: 2 * SERVER_GROUPINGS.length - 1 }, () => "visit")
    )
    expect(rows.steps.map((step) => step.label)).toEqual(
      SERVER_GROUPINGS.map((g) => g.label)
    )
    expect(stepProblems(rows.steps)).toEqual([])
    expect(cores.steps).toHaveLength(1)
    expect(cores.stage.kind === "grafana" ? cores.stage.page : "").toMatch(
      /^\/d-solo\/who-dunnit-forensic\/\?.*panelId=32/
    )
  })

  it("walks the call's rows and the pipelines' graphs for an essay, each screen saying it is sample data (#3476)", () => {
    const sample = homeServer.sample.parse(HOME_SAMPLE)
    const call = homeCall.walk(sample)
    const pipelines = homePipelines.walk(sample)
    for (const walk of [call, pipelines]) {
      expect(stepProblems(walk.steps)).toEqual([])
      expect(walk.stage).toMatchObject({ kind: "grafana", band: SAMPLE_BAND })
    }
    expect(
      call.steps.map((step, i) =>
        i === 0 && call.stage.kind === "grafana"
          ? new URL(call.stage.page, "http://g").searchParams.get(ROW_PARAM)
          : step.action.kind === "visit"
            ? new URL(step.action.path, "http://g").searchParams.get(ROW_PARAM)
            : null
      )
    ).toEqual([
      "Each week made into a video",
      "Rust Rounds essays, the fourth job",
      "Mock interview essays, the seventh job",
      "LANE: when the render may run",
    ])
    // No step taps, so each row's picture may be shorter than the walk's
    // screen, the tallest row's (WALK10's `walkPictureProblem`): LANE's
    // height moves the screen, never another row's shape.
    expect(call.steps.every((step) => step.action.kind !== "tap")).toBe(true)
    // Only the Rust Rounds row's longest wait is empty, with nothing waiting.
    expect(call.stage).toMatchObject({
      noData: { "Rust Rounds essays, the fourth job": 1 },
    })
    expect(pipelines.stage).not.toHaveProperty("noData")
    expect(
      pipelines.stage.kind === "grafana" ? pipelines.stage.page : ""
    ).toMatch(/^\/d-solo\/pipelines\/\?.*panelId=1/)
    expect(SAMPLE_BAND).toMatch(/sample/i)
  })

  it("walks the rows that tell a slow stage held by our caps from a full box, banded as sample data", () => {
    const walk = homePressure.walk(homeServer.sample.parse(HOME_SAMPLE))
    expect(stepProblems(walk.steps)).toEqual([])
    expect(walk.stage).toMatchObject({ kind: "grafana", band: SAMPLE_BAND })
    expect(walk.stage).not.toHaveProperty("noData")
    const pages = walk.steps.map((step, i) =>
      i === 0 && walk.stage.kind === "grafana"
        ? walk.stage.page
        : step.action.kind === "visit"
          ? step.action.path
          : ""
    )
    expect(
      pages.map((page) => {
        const url = new URL(page, "http://g")
        return [url.pathname, url.searchParams.get(ROW_PARAM)]
      })
    ).toEqual([
      ["/d/file-host-dashboard/", "Shared stages: what other work waits on"],
      ["/d/who-dunnit-forensic/", "CPU — who is using it, and who is waiting"],
      ["/d/file-host-dashboard/", "Metal — what the services cost the host"],
    ])
  })

  it("bands the essay walks and the portfolio-only capture as sample data (C1481)", () => {
    const sample = homeServer.sample.parse(HOME_SAMPLE)
    const walked = Object.values(dashboards).flatMap((entry) =>
      typeof entry === "object" && "walk" in entry ? [entry.walk(sample)] : []
    )
    for (const walk of walked) expect(walk.stage.kind).toBe("grafana")
    // The portfolio-only walk also carries the sample band, but is not an
    // essay input and must not be added to the renderer’s DASHBOARD_WALKS.
    expect(
      new Set(
        walked
          .filter(
            (w) => w.stage.kind === "grafana" && w.stage.band === SAMPLE_BAND
          )
          .map((w) => w.app)
      )
    ).toEqual(new Set([...DASHBOARD_WALKS, "home-portfolio"]))
    expect(DASHBOARD_WALKS.has("home-portfolio")).toBe(false)
  })

  it("a visit stays on the stage: a path from /, never another origin", () => {
    const visit = (path: string): Step => ({
      label: "Visits",
      action: { kind: "visit", path },
      holdMs: 1000,
    })
    expect(stepProblems([open, visit("/d-solo/x/?panelId=1")])).toEqual([])
    for (const path of [
      "https://example.com/",
      "//example.com/x",
      "/\\example.com/x",
      "/\t/example.com/x",
      "x",
    ]) {
      expect(stepProblems([open, visit(path)])).toEqual([
        "Visits: it visits a path of the stage, from /",
      ])
    }
  })

  it("a row's page is its whole dashboard, in kiosk, naming the row the stage shoots", () => {
    const sample = homeServer.sample.parse(HOME_SAMPLE)
    for (const grouping of SERVER_GROUPINGS) {
      const url = new URL(rowPath(grouping, sample), sample.origin)
      expect(url.pathname).toBe(`/d/${grouping.dashboard}/`)
      expect(url.searchParams.get(ROW_PARAM)).toBe(grouping.row)
      expect(url.searchParams.has("kiosk")).toBe(true)
      expect(url.search.endsWith("&kiosk")).toBe(true)
    }
  })

  it("the server episode's words fit its walk, a chapter a grouping", () => {
    const words = WalkthroughSchema.parse(
      JSON.parse(
        readFileSync(
          new URL("../../walks/home-server.json", import.meta.url),
          "utf8"
        )
      )
    )
    const screens = 2 * SERVER_GROUPINGS.length
    expect(words.fill.chapters.map((c) => c.from)).toEqual(
      SERVER_GROUPINGS.map((_, i) => 2 * i)
    )
    const snips = Array.from({ length: screens }, (_, i) => ({
      file: `snips/0${String(i + 1)}.png`,
      label: `panel ${String(i + 1)}`,
      atMs: i * 2400,
    }))
    expect(
      walkthroughProblems(words, {
        schema: "some-ui.walk/1",
        app: "home-server",
        version: "0.42.1",
        viewport: { width: 1000, height: 640, scale: 1 },
        snips,
        taps: [],
        lengthMs: screens * 2400,
      })
    ).toEqual([])
  })
})
