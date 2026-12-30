/**
 * @vitest-environment jsdom
 */
import type * as IntentKit from "@some-ui/intent-kit"
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"

import type * as SittingsHome from "@/lib/clock/sittings-home"
import type { LeftsAsk } from "@/lib/home-link/app-event-lefts"
import type { Pairing } from "@/lib/home-link/model"
import type { Asked } from "@/lib/home-link/while-busy"
import { FRESH_MS } from "@/lib/pull-refresh/policy"

type Home = (ask: LeftsAsk) => Asked

const away: Home = () => ({ kind: "unreachable" })

const home: { answer: Home; asks: Array<LeftsAsk> } = vi.hoisted(() => ({
  answer: (): Asked => ({ kind: "unreachable" }),
  asks: [],
}))
const reported: { summaries: Array<string> } = vi.hoisted(() => ({
  summaries: [],
}))

vi.mock("@/lib/home-link/app-event-lefts", () => ({
  askLefts: (ask: LeftsAsk): Promise<Asked> => {
    home.asks.push(ask)
    return Promise.resolve(home.answer(ask))
  },
}))

vi.mock("@/lib/home-link/index", () => ({
  pairing: (): Pairing => ({ kind: "paired", id: "p" }),
}))
vi.mock("@some-ui/intent-kit", async (importOriginal) => {
  const real = await importOriginal<typeof IntentKit>()
  return {
    ...real,
    reportFailure: (failure: { error: { summary: string } }): void => {
      reported.summaries.push(failure.error.summary)
    },
  }
})

const NOW = new Date("2026-12-07T15:00:00.000Z")

type Left = {
  readonly pipeline: string
  readonly affordance: string
  readonly surface: "apk" | "web"
  readonly at: string
  readonly startedAt: string
  readonly place: string
}

/** A topik read aloud of half an hour, left at `at`. */
const left = (at: string): Left => {
  const atMs = Date.parse(at)
  return {
    pipeline: "topik",
    affordance: "routine-read-aloud",
    surface: "apk",
    at,
    startedAt: new Date(atMs - 30 * 60_000).toISOString(),
    place: "reading",
  }
}

const answered = (body: unknown, status = 200): Asked => ({
  kind: "answered",
  answer: { status, body: JSON.stringify(body) },
})

/** Home holding `lefts`: each read gives those in its window, all of them unless it is wider than `widest`. */
const holding =
  (lefts: ReadonlyArray<Left>, widest = Infinity): Home =>
  (ask) => {
    const from = Date.parse(ask.from)
    const to = Date.parse(ask.to)
    const inside = lefts.filter(
      (l) => Date.parse(l.at) >= from && Date.parse(l.at) <= to
    )
    const partial = to - from > widest && inside.length > 1
    return answered({ lefts: partial ? inside.slice(0, 1) : inside, partial })
  }

const load = (): Promise<typeof SittingsHome> =>
  import("@/lib/clock/sittings-home")

/** The app comes back to the front, and what that asks is answered. */
const comeBack = async (): Promise<void> => {
  document.dispatchEvent(new Event("visibilitychange"))
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  vi.resetModules()
  home.answer = away
  home.asks = []
  reported.summaries = []
})

describe("CLS3: Clock counts the sittings home recorded, and keeps them when home doesn't answer", () => {
  it("turns home's lefts into practice Clock counts", async () => {
    home.answer = holding([left("2026-12-07T10:30:00.000Z")])
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice()).toEqual([
      expect.objectContaining({ practice: "topik", reached: "stayed" }),
    ])
    expect(home.asks.length).toBeGreaterThan(0)
    expect(reported.summaries).toEqual([])
  })

  it.each<[string, Asked, boolean]>([
    ["away from home", { kind: "unreachable" }, false],
    ["not paired", { kind: "unpaired" }, false],
    [
      "serving no such read yet (404)",
      answered({ error: "not found" }, 404),
      false,
    ],
    [
      "refusing the read (422)",
      answered({ error: { details: { affordance: "1 to 16 of them" } } }, 422),
      true,
    ],
    ["failing (500)", answered({ error: "storage" }, 500), true],
    ["answering with something that isn't lefts", answered({ rows: [] }), true],
  ])("keeps what home last gave when home is %s", async (_, asked, said) => {
    home.answer = holding([left("2026-12-07T10:30:00.000Z")])
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    const before = sittings.recordedPractice()
    let told = 0
    sittings.subscribeRecorded(() => (told += 1))
    home.answer = (): Asked => asked
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice()).toBe(before)
    expect(told).toBe(0)
    expect(reported.summaries.length > 0).toBe(said)
  })

  it("asks nothing as the app comes back moments after home answered all of it, but all of it again as that ages, and at once where home didn't answer (#4572)", async () => {
    const sittings = await load()
    const stop = sittings.watchRecorded()
    onTestFinished(stop)
    await comeBack()
    const once = home.asks.length / 2
    expect(once).toBeGreaterThan(0)
    home.answer = holding([])
    await comeBack()
    expect(home.asks).toHaveLength(once * 3)
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    for (let n = 0; n < 3; n += 1)
      document.dispatchEvent(new Event("visibilitychange"))
    await vi.advanceTimersByTimeAsync(FRESH_MS / 2)
    expect(home.asks).toHaveLength(once * 3)
    // What this phone sent since that answer counts without another return.
    home.answer = holding([left(new Date().toISOString())])
    await vi.advanceTimersByTimeAsync(FRESH_MS / 2)
    expect(home.asks).toHaveLength(once * 4)
    expect(sittings.recordedPractice()).toHaveLength(1)
  })

  it("asks again as the app comes back where home gave only half of a window (#4572)", async () => {
    const lefts = [
      left("2026-11-20T10:30:00.000Z"),
      left("2026-12-01T10:30:00.000Z"),
      left("2026-12-07T10:30:00.000Z"),
    ]
    const all = holding(lefts, 2 * 86_400_000)
    // The first half asked for alone gets no answer, once.
    let widest = 0
    let isCut = false
    home.answer = (ask): Asked => {
      const wide = Date.parse(ask.to) - Date.parse(ask.from)
      const isHalf = wide <= widest * 0.6
      widest = Math.max(widest, wide)
      if (!isHalf || isCut) return all(ask)
      isCut = true
      return { kind: "unreachable" }
    }
    const sittings = await load()
    onTestFinished(sittings.watchRecorded())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(isCut).toBe(true)
    const asked = home.asks.length
    await comeBack()
    expect(home.asks.length).toBeGreaterThan(asked)
    const again = home.asks.length
    await comeBack()
    expect(home.asks).toHaveLength(again)
  })

  it("starts with no recorded practice when home has never answered", async () => {
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice()).toEqual([])
  })

  it("asks a partial window again in narrower ones, and drops no left", async () => {
    const lefts = [
      left("2026-11-20T10:30:00.000Z"),
      left("2026-12-01T10:30:00.000Z"),
      left("2026-12-07T10:30:00.000Z"),
    ]
    home.answer = holding(lefts, 2 * 86_400_000)
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice()).toHaveLength(3)
    expect(home.asks.length).toBeGreaterThan(2)
    expect(reported.summaries).toEqual([])
  })

  it("keeps and says an hour still partial", async () => {
    home.answer = (ask): Asked =>
      answered({ lefts: [left(ask.from)], partial: true })
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice().length).toBeGreaterThan(0)
    expect(reported.summaries.length).toBeGreaterThan(0)
  })

  it("lets a window home answered replace what it held there", async () => {
    home.answer = holding([left("2026-12-07T10:30:00.000Z")])
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    home.answer = holding([])
    await sittings.refreshRecorded(NOW)
    expect(sittings.recordedPractice()).toEqual([])
  })

  it("keeps the later refresh's answers when an earlier one lands after it", async () => {
    const sittings = await load()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const links = await import("@/lib/home-link/app-event-lefts")
    const ask = vi.spyOn(links, "askLefts")
    ask.mockImplementationOnce(async () => {
      await gate
      return answered({
        lefts: [left("2026-12-07T10:30:00.000Z")],
        partial: false,
      })
    })
    const first = sittings.refreshRecorded(NOW)
    home.answer = holding([])
    await sittings.refreshRecorded(NOW)
    release()
    await first
    expect(sittings.recordedPractice()).toEqual([])
  })

  it("asks no further halves once a later refresh took over", async () => {
    const sittings = await load()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const links = await import("@/lib/home-link/app-event-lefts")
    const ask = vi.spyOn(links, "askLefts")
    // The first read says it holds more than it gave: a partial window.
    ask.mockImplementationOnce(async () => {
      await gate
      return answered({ lefts: [], partial: true })
    })
    const first = sittings.refreshRecorded(NOW)
    home.answer = holding([])
    await sittings.refreshRecorded(NOW)
    const asked = home.asks.length
    release()
    await first
    // The superseded refresh halved nothing more.
    expect(home.asks.length).toBe(asked)
  })
  it("places what home gave again in a new time zone, with no new answer", async () => {
    const zone = process.env.TZ
    onTestFinished(() => {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    })
    process.env.TZ = "America/New_York"
    home.answer = holding([left("2026-12-07T10:30:00.000Z")])
    const sittings = await load()
    await sittings.refreshRecorded(NOW)
    const east = sittings.recordedPractice()
    const asked = home.asks.length
    process.env.TZ = "America/Los_Angeles"
    const west = sittings.recordedPractice()
    expect(home.asks.length).toBe(asked)
    expect(west).not.toBe(east)
    // The same sitting, three hours earlier on the western wall.
    expect(west.map((r) => r.from)).toEqual(east.map((r) => r.from - 180))
  })

  it("keeps no left from before the read once home answers", async () => {
    const { replaced } = await import("@/lib/clock/sittings-held")
    const old = left("2026-10-01T10:00:00.000Z")
    const recent = left("2026-12-07T10:30:00.000Z")
    const sinceMs = Date.parse("2026-10-11T04:00:00.000Z")
    expect(replaced([old, recent], [], sinceMs)).toEqual([recent])
  })
})
