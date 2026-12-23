/**
 * What a walk's step does and what it leaves in evidence.json (C2426, C2428),
 * over a stage stood in for one (`ActingStage`): each action a probe walk
 * uses, and each field its evidence carries. And the stand-in home's
 * network switch the walk drives (`apps/mobile/compat/stub-home.mjs`).
 */
import { spawn } from "node:child_process"
import type { ChildProcess } from "node:child_process"
import { createServer } from "node:net"
import { fileURLToPath } from "node:url"
import type { ActingStage, Step } from "@video-motion/walk/run"
import { act, evidenceOf, stepProblems } from "@video-motion/walk/run"
import { errors } from "playwright-core"
import { afterEach, describe, expect, it } from "vitest"

/** A stage that answers from what it is told, and says what was done to it. */
function stage(
  options: {
    /** What `evaluate` answers, by the expression's start. */
    readonly evaluate?: (expression: string) => unknown
    /** How a wait for a part of the page ends: shown, timed out, or failed otherwise. */
    readonly waitFor?: "shown" | "timeout" | "broken"
  } = {}
): { readonly stage: ActingStage; readonly did: Array<string> } {
  const did: Array<string> = []
  const locator = (
    selector: string
  ): ReturnType<ActingStage["page"]["locator"]> => {
    const found: ReturnType<ActingStage["page"]["locator"]> = {
      first: () => found,
      boundingBox: () =>
        Promise.resolve({ x: 10, y: 20, width: 30, height: 40 }),
      click: () => {
        did.push(`click ${selector}`)
        return Promise.resolve()
      },
      fill: () => Promise.resolve(),
      pressSequentially: () => Promise.resolve(),
      selectOption: (option) => {
        did.push(`select ${selector} ${option.label}`)
        return Promise.resolve([])
      },
      scrollIntoViewIfNeeded: () => Promise.resolve(),
      waitFor: () => {
        const how = options.waitFor ?? "shown"
        if (how === "timeout")
          return Promise.reject(new errors.TimeoutError("not shown"))
        if (how === "broken") return Promise.reject(new Error("page gone"))
        return Promise.resolve()
      },
    }
    return found
  }
  return {
    did,
    stage: {
      page: {
        locator,
        reload: () => Promise.resolve(),
        goto: () => Promise.resolve(),
        waitForTimeout: () => Promise.resolve(),
        waitForEvent: () =>
          Promise.resolve({
            setFiles: (file: string): Promise<void> => {
              did.push(`file ${file}`)
              return Promise.resolve()
            },
          }),
        evaluate: (expression) =>
          Promise.resolve(options.evaluate?.(expression) ?? null),
      },
      place: (x, y) => ({ x, y }),
      origin: "https://localhost",
      device: {
        wallClock: () => Promise.resolve(Date.UTC(2026, 10, 2, 12, 20, 0)),
        jump: (minutes): Promise<void> => {
          did.push(`jump ${String(minutes)}`)
          return Promise.resolve()
        },
        resume: (awayTo): Promise<void> => {
          did.push(
            `resume ${awayTo === undefined ? "-" : new Date(awayTo).toISOString()}`
          )
          return Promise.resolve()
        },
        network: (at): Promise<void> => {
          did.push(`network ${at}`)
          return Promise.resolve()
        },
      },
    },
  }
}

describe("a probe walk's actions (C2426, C2428)", () => {
  it("picks a native select's option by its words, shown as a tap on it", async () => {
    const { stage: s, did } = stage()
    const at = await act(s, "Rest", {
      kind: "select",
      target: "select#what",
      label: "Rest",
    })
    expect(did).toEqual(["select select#what Rest"])
    expect(at).toEqual({ x: 25, y: 40 })
  })

  it("turns the home network off and on through the stage's device", async () => {
    const { stage: s, did } = stage()
    await act(s, "away", { kind: "network", at: "away" })
    await act(s, "home", { kind: "network", at: "home" })
    expect(did).toEqual(["network away", "network home"])
  })

  it("comes back at the time a resume names, or as it was without one", async () => {
    const { stage: s, did } = stage()
    await act(s, "back", { kind: "resume", at: "2026-11-02T12:20:00.000Z" })
    await act(s, "back", { kind: "resume" })
    expect(did).toEqual(["resume 2026-11-02T12:20:00.000Z", "resume -"])
  })

  it("refuses a resume to a time that is no time, before anything runs", () => {
    const steps: ReadonlyArray<Step> = [
      { label: "Opens", action: { kind: "open" }, holdMs: 1000 },
      {
        label: "Back",
        action: { kind: "resume", at: "tea time" },
        holdMs: 1000,
      },
    ]
    expect(stepProblems(steps)).toEqual([
      "Back: it comes back at a time that is no time",
    ])
  })

  it("leaves an optional control the app did not show untapped, and fails on any other trouble", async () => {
    const tap = {
      kind: "tap",
      target: 'button:has-text("Later")',
      optional: true,
    } as const
    const absent = stage({ waitFor: "timeout" })
    expect(await act(absent.stage, "Later", tap)).toBe("absent")
    expect(absent.did).toEqual([])
    const shown = stage()
    expect(await act(shown.stage, "Later", tap)).toEqual({ x: 25, y: 40 })
    expect(shown.did).toEqual(['click button:has-text("Later")'])
    await expect(
      act(stage({ waitFor: "broken" }).stage, "Later", tap)
    ).rejects.toThrow("page gone")
  })
})

describe("a probe walk's evidence (C2426, C2428)", () => {
  const page = (expression: string): unknown =>
    expression.startsWith("({ now")
      ? { now: "2026-11-02T12:20:01.000Z", zone: "UTC" }
      : { "some-ui:clock-records": "[]", "walk:car-mocked": null }

  it("keeps a step's clocks, the time it jumped to, its network move, what it rests on that is mocked, and what it read", async () => {
    const { stage: s } = stage({ evaluate: page })
    const back = await evidenceOf(
      s,
      {
        label: "12:20, parked: picked up again",
        action: { kind: "resume", at: "2026-11-02T12:20:00.000Z" },
        holdMs: 1000,
        reads: ["some-ui:clock-records", "walk:car-mocked"],
        mocked: ["car (Bluetooth stand-in)"],
      },
      "snips/01.png",
      1234.4,
      false
    )
    expect(back).toEqual({
      step: "12:20, parked: picked up again",
      snip: "snips/01.png",
      elapsedMs: 1234,
      device: "2026-11-02T12:20:00.000Z",
      page: { now: "2026-11-02T12:20:01.000Z", zone: "UTC" },
      resumed: true,
      jumpedTo: "2026-11-02T12:20:00.000Z",
      mocked: ["car (Bluetooth stand-in)"],
      storage: { "some-ui:clock-records": "[]", "walk:car-mocked": null },
    })
    const away = await evidenceOf(
      s,
      { label: "Leaving", action: { kind: "network", at: "away" }, holdMs: 1 },
      "snips/02.png",
      0,
      false
    )
    expect(away.network).toBe("away")
    const deck = await evidenceOf(
      s,
      {
        label: "Later",
        action: { kind: "tap", target: "b", optional: true },
        holdMs: 1,
      },
      "snips/03.png",
      0,
      true
    )
    expect(deck.absent).toBe(true)
  })

  it("refuses a page whose clock or storage it can't read as they are", async () => {
    const step: Step = {
      label: "Reads",
      action: { kind: "dwell", ms: 1 },
      holdMs: 1,
      reads: ["k"],
    }
    const noClock = stage({ evaluate: () => ({ now: 5 }) }).stage
    await expect(evidenceOf(noClock, step, "a.png", 0, false)).rejects.toThrow()
    const badStorage = stage({
      evaluate: (e) =>
        e.startsWith("({ now") ? { now: "x", zone: "UTC" } : { k: 7 },
    }).stage
    await expect(
      evidenceOf(badStorage, step, "a.png", 0, false)
    ).rejects.toThrow()
  })
})

describe("the stand-in home's network switch (C2428)", () => {
  const STUB = fileURLToPath(
    new URL("../../../../apps/mobile/compat/stub-home.mjs", import.meta.url)
  )
  let stub: ChildProcess | null = null
  afterEach(() => {
    stub?.kill()
    stub = null
  })

  /** A port nothing listens on, now. */
  const freePort = (): Promise<number> =>
    new Promise((resolve, reject) => {
      const server = createServer()
      server.once("error", reject)
      server.listen(0, "127.0.0.1", () => {
        const address = server.address()
        const port =
          typeof address === "object" && address !== null ? address.port : 0
        server.close(() => resolve(port))
      })
    })

  /** Whether home answers a request, or drops it. */
  const answers = async (port: number): Promise<boolean> => {
    try {
      await fetch(`http://127.0.0.1:${String(port)}/api/v1/anything`)
      return true
    } catch {
      return false
    }
  }

  it("drops every request while away, logged and unanswered, and answers again once calm", async () => {
    const port = await freePort()
    const control = await freePort()
    stub = spawn(process.execPath, [
      STUB,
      "--port",
      String(port),
      "--control",
      String(control),
    ])
    const up = async (): Promise<void> => {
      for (let i = 0; i < 50; i++) {
        try {
          await fetch(`http://127.0.0.1:${String(control)}/counts`)
          return
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
      }
      throw new Error("the stand-in home never came up")
    }
    await up()
    const post = async (path: string): Promise<unknown> =>
      (
        await fetch(`http://127.0.0.1:${String(control)}${path}`, {
          method: "POST",
        })
      ).json()
    expect(await answers(port)).toBe(true)
    expect(await post("/away")).toEqual({ away: true })
    expect(await answers(port)).toBe(false)
    // Logged, so a run's stand-in log says what was asked while away.
    const all = (await (
      await fetch(`http://127.0.0.1:${String(control)}/all`)
    ).json()) satisfies unknown
    expect(JSON.stringify(all)).toContain('"status":"away"')
    expect(await post("/calm")).toEqual({
      busySeconds: 0,
      slowMs: 0,
      away: false,
    })
    expect(await answers(port)).toBe(true)
  })
})

describe("a guide's actions (C2741)", () => {
  it("gives the file to the control tapped, shown as a tap on it", async () => {
    const { stage: s, did } = stage()
    const at = await act(s, "Pick", {
      kind: "pick",
      target: "button",
      file: "/tmp/podcast.mp3",
    })
    expect(did).toContain("file /tmp/podcast.mp3")
    expect(at).toEqual({ x: 25, y: 40 })
  })

  const seed = {
    kind: "ask",
    method: "POST",
    path: "/api/sessions",
    body: { name: "Drill" },
  } as const

  it("asks the app's own API for a sample record, and shows no tap", async () => {
    const asked: Array<string> = []
    const { stage: s } = stage({
      evaluate: (expression) => {
        asked.push(expression)
        return 201
      },
    })
    expect(await act(s, "seed", seed)).toBeNull()
    expect(asked[0]).toContain('fetch("/api/sessions"')
  })

  it("fails the step when the app refuses the record, or the path leaves it", async () => {
    const { stage: s } = stage({ evaluate: () => 404 })
    await expect(act(s, "seed", seed)).rejects.toThrow("answered 404")
    await expect(
      act(s, "seed", { ...seed, path: "//elsewhere/x" })
    ).rejects.toThrow("leaves the stage")
  })
})
