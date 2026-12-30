/**
 * @vitest-environment jsdom
 *
 * Whether home takes what came with a contract epoch, waited for where home
 * hasn't said yet (#4395), over the one ask of it the app makes; and that the
 * Jobs record waits so for the epoch home first keeps its share's days at
 * (paulgsc/server#1792).
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { CompatAsked } from "@/lib/home-link/compat-read"
import type { Serves } from "@/lib/home-link/serves-model"

const home = vi.hoisted(
  (): {
    epoch: number
    says: (said: CompatAsked) => void
  } => ({ epoch: 54, says: () => undefined })
)
vi.mock("@/lib/home-link/compat-read", () => ({
  askCompat: (): Promise<CompatAsked> =>
    new Promise((resolve) => {
      home.says = resolve
    }),
}))
const link = vi.hoisted(() => ({
  isStopping: false,
  heard: new Set<() => void>(),
}))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  homeLink: (): unknown => ({
    getSnapshot: () => ({
      drain: { kind: "draining", stopping: link.isStopping },
    }),
    subscribe: (listener: () => void): (() => void) => {
      link.heard.add(listener)
      return (): void => {
        link.heard.delete(listener)
      }
    },
  }),
}))
vi.mock("@some-ui/server-routes", async (actual) => ({
  ...(await actual<object>()),
  get SERVER_CONTRACT_EPOCH(): number {
    return home.epoch
  },
}))

const answer = (body: object, status = 200): CompatAsked => ({
  kind: "answered",
  answer: { status, body: JSON.stringify(body) },
})
const FITS = answer({ supported: true })
const OLDER = answer({ supported: false, deploy: "wanted" })

/** The app started: what the Jobs record is told, and home's ask. */
async function started(): Promise<{
  takes: () => Promise<boolean>
  ask: () => Promise<unknown>
}> {
  const { phoneJobs } = await import("@/lib/jobs")
  const { servesRun } = await import("@/lib/home-link/serves-now")
  return {
    takes: () => phoneJobs().keeping.takesUntouched(),
    ask: () => servesRun().ask("start"),
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  home.epoch = 54
  link.isStopping = false
  link.heard.clear()
  return (): void => {
    vi.useRealTimers()
  }
})

describe("whether home keeps the days a jobs file said, with its share", () => {
  it.each<[string, CompatAsked, boolean]>([
    ["serves this build", FITS, true],
    ["is older", OLDER, false],
    ["says nothing of it", answer({}, 404), false],
    ["gives no answer", { kind: "unreachable" }, false],
  ])(
    "is waited for until home, asked as the app starts, %s, and known from then",
    async (_, said, takes) => {
      const app = await started()
      const told = vi.fn()
      // The file is ready before home is even asked.
      void app.takes().then(told)
      const asked = app.ask()
      await vi.advanceTimersByTimeAsync(5_000)
      expect(told).not.toHaveBeenCalled()
      home.says(said)
      await asked
      await vi.advanceTimersByTimeAsync(0)
      expect(told).toHaveBeenCalledWith(takes)
      expect(await app.takes()).toBe(takes)
    }
  )

  it("waits for what home says asked again, not for what it said before", async () => {
    const app = await started()
    const first = app.ask()
    home.says(OLDER)
    await first
    void app.ask()
    const told = app.takes()
    home.says(FITS)
    expect(await told).toBe(true)
  })

  it("is no after ten seconds without a word, so a file is never held for good", async () => {
    const app = await started()
    void app.ask()
    const told = vi.fn()
    void app.takes().then(told)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(told).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(told).toHaveBeenCalledWith(false)
  })

  it("isn't waited for by a run told to stop, which leaves nothing waiting or listening", async () => {
    const app = await started()
    void app.ask()
    const told = vi.fn()
    void app.takes().then(told)
    await vi.advanceTimersByTimeAsync(1_000)
    for (const listener of link.heard) listener()
    await vi.advanceTimersByTimeAsync(0)
    expect(told).not.toHaveBeenCalled()
    link.isStopping = true
    for (const listener of link.heard) listener()
    await vi.advanceTimersByTimeAsync(0)
    expect(told).toHaveBeenCalledWith(false)
    expect(vi.getTimerCount()).toBe(0)
    expect(link.heard.size).toBe(0)
  })

  it("is no at once in a build made against an older home", async () => {
    home.epoch = 53
    const app = await started()
    void app.ask()
    expect(await app.takes()).toBe(false)
  })
})

describe("whether to offer what is kept here until home takes it", () => {
  it.each<[string, Serves | null, boolean]>([
    ["serves this build", "fits", true],
    ["is newer than this build", "too-old", true],
    ["hasn't said", null, true],
    ["is older and updating", "updating", false],
    ["is older", "not-yet", false],
  ])("follows home, which %s", async (_, said, offered) => {
    const { homeMayTake } = await import("@/lib/home-link/home-takes")
    expect(homeMayTake(54, said)).toBe(offered)
    // This build's own copy of home is older than what it would send.
    expect(homeMayTake(55, said)).toBe(false)
  })
})
