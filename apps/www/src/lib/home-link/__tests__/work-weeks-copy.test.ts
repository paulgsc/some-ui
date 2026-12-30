import type { HomeSpan, HomeWork } from "@some-ui/rust-rounds"
/**
 * @vitest-environment jsdom
 *
 * The work tracker's weeks as home last gave them, kept on the phone (HS8,
 * #4277): away from home and after a restart, under one pairing, and past
 * the room they have.
 */
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { COPIES } from "@/lib/home-link/copy-keys"
import type { Pairing } from "@/lib/home-link/model"
import type { homeWeekIn, keepHomeWeeks } from "@/lib/home-link/work-weeks-copy"

const link = vi.hoisted((): { pairing: unknown } => ({ pairing: null }))
vi.mock("@/lib/home-link/index", async (original) => ({
  ...(await original<object>()),
  pairing: (): unknown => link.pairing,
}))

const ONE: Pairing = { kind: "paired", id: "one" }

const span = (id: string, week: string, countedSeconds = 60): HomeSpan => ({
  id,
  week,
  ticket: "TB-101",
  step: "read",
  exercise: null,
  points: [1],
  device: "Other phone",
  startedAt: "2026-12-20T09:00:00.000Z",
  keptAt: "2026-12-20T09:00:00.000Z",
  closed: {
    at: "2026-12-20T10:00:00.000Z",
    stoppedBy: "you",
    answer: "part",
    countedSeconds,
    keptAt: "2026-12-20T10:00:00.000Z",
  },
})

/** The app opened: everything it holds in memory starts over. */
type App = {
  /** Keeps `weeks`' spans, with no work at the desk. */
  readonly keep: (
    storage: Parameters<typeof keepHomeWeeks>[0],
    pairing: string,
    weeks: Readonly<Record<string, ReadonlyArray<HomeSpan>>>
  ) => void
  readonly keepWork: typeof keepHomeWeeks
  readonly weekIn: typeof homeWeekIn
  readonly shown: (week: string) => ReadonlyArray<HomeSpan>
  readonly work: (week: string) => HomeWork
}
async function launch(): Promise<App> {
  vi.resetModules()
  const [copy, spans] = await Promise.all([
    import("@/lib/home-link/work-weeks-copy"),
    import("@/lib/home-link/rust-spans"),
  ])
  return {
    keep: (storage, pairing, weeks) =>
      copy.keepHomeWeeks(
        storage,
        pairing,
        Object.fromEntries(
          Object.entries(weeks).map(([week, spans]) => [
            week,
            { spans, desk: [] },
          ])
        )
      ),
    keepWork: copy.keepHomeWeeks,
    weekIn: copy.homeWeekIn,
    shown: (week) => spans.homeWeekWork(week).spans,
    work: spans.homeWeekWork,
  }
}

beforeEach(() => {
  link.pairing = ONE
})
afterEach(() => {
  localStorage.clear()
})

it("says the same after a restart with no home in reach, each week as home last gave it", async () => {
  const app = await launch()
  app.keep(localStorage, "one", {
    w51: [span("a", "w51")],
    w52: [span("b", "w52", 60)],
  })
  app.keep(localStorage, "one", { w52: [span("b", "w52", 90)] })
  const again = await launch()
  expect(again.shown("w51")).toEqual([span("a", "w51")])
  expect(again.shown("w52")).toEqual([span("b", "w52", 90)])
  expect(again.shown("w50")).toEqual([])
  // What home no longer gives of a week is gone from it.
  again.keep(localStorage, "one", { w51: [] })
  expect((await launch()).shown("w51")).toEqual([])
})

it("keeps the work the desk measured beside the spans, and none of a week kept before it was told (RR43)", async () => {
  const stretch = {
    id: "d",
    week: "w52",
    ticket: "TB-101",
    exercise: 1,
    at: "2026-12-24T09:00:00.000Z",
    seconds: 540,
    done: true,
  }
  const app = await launch()
  app.keepWork(localStorage, "one", { w52: { spans: [], desk: [stretch] } })
  expect((await launch()).work("w52").desk).toEqual([stretch])

  // A week past the room by itself keeps its spans, and its desk's work only
  // for the open page.
  const many = Array.from({ length: 800 }, (_, n) => ({
    ...stretch,
    id: String(n),
  }))
  app.keepWork(localStorage, "one", {
    w52: { spans: [span("b", "w52")], desk: many },
  })
  expect(app.weekIn(localStorage, ONE, "w52").desk).toHaveLength(800)
  expect((await launch()).work("w52")).toMatchObject({
    spans: [{ id: "b" }],
    desk: [],
  })

  const { key } = COPIES.workWeeks
  const weeks = [{ week: "w52", spans: [span("b", "w52")] }]
  localStorage.setItem(key, JSON.stringify({ pairing: "one", weeks }))
  expect((await launch()).work("w52")).toMatchObject({
    spans: [{ id: "b" }],
    desk: [],
  })
})

it("shows nothing of another home's, nor before the pairing is read", async () => {
  const app = await launch()
  app.keep(localStorage, "one", { w52: [span("b", "w52")] })
  for (const pairing of [
    { kind: "reading" },
    { kind: "unpaired" },
    { kind: "paired", id: "two" },
  ]) {
    link.pairing = pairing
    expect(app.shown("w52")).toEqual([])
  }
  app.keep(localStorage, "two", { w51: [span("c", "w51")] })
  expect(app.shown("w51")).toHaveLength(1)
  expect(app.shown("w52")).toEqual([])
  link.pairing = ONE
  expect((await launch()).shown("w52")).toEqual([])
})

it("lets the week home gave longest ago go past its room, and keeps the rest", async () => {
  const app = await launch()
  const many = (week: string): ReadonlyArray<HomeSpan> =>
    Array.from({ length: 60 }, (_, n) => span(`${week}-${String(n)}`, week))
  for (const week of ["w49", "w50", "w51"])
    app.keep(localStorage, "one", { [week]: many(week) })
  // Read again, so no longer the one given longest ago.
  app.keep(localStorage, "one", { w49: many("w49") })
  app.keep(localStorage, "one", { w52: many("w52") })
  const text = localStorage.getItem(COPIES.workWeeks.key) ?? ""
  expect(text.length).toBeLessThanOrEqual(COPIES.workWeeks.bytes)
  const weeks = ["w49", "w50", "w51", "w52"]
  const showing = ({ weekIn }: App): ReadonlyArray<string> =>
    weeks.filter((week) => weekIn(localStorage, ONE, week).spans.length > 0)
  // The open page still shows all home gave it.
  expect(showing(app)).toEqual(weeks)
  expect(showing(await launch())).toEqual(["w49", "w51", "w52"])

  // Of one run's weeks, the first asked for is the open one, and stays.
  app.keep(localStorage, "one", {
    w52: many("w52"),
    w49: many("w49"),
    w50: many("w50"),
    w51: many("w51"),
  })
  expect(showing(await launch())).toEqual(["w49", "w50", "w52"])

  // A week past the room by itself shows while the page is open.
  const long = Array.from({ length: 300 }, (_, n) => span(String(n), "w53"))
  app.keep(localStorage, "one", { w53: long })
  expect(app.weekIn(localStorage, ONE, "w53").spans).toHaveLength(300)
})

it("keeps what home said for the page when the phone has no room for it", async () => {
  const app = await launch()
  const storage = memoryStorage()
  storage.full = true
  app.keep(storage, "one", { w52: [span("b", "w52")] })
  expect(storage.map.size).toBe(0)
  expect(app.weekIn(storage, ONE, "w52").spans).toHaveLength(1)
})

it("keeps the weeks it can read of a record another build wrote, and none of one it can't", async () => {
  const { key } = COPIES.workWeeks
  const weeks = [
    { week: "w51", spans: [{ id: "a" }] },
    { week: "w52", spans: [span("b", "w52")] },
  ]
  localStorage.setItem(key, JSON.stringify({ pairing: "one", weeks }))
  const app = await launch()
  expect(app.shown("w51")).toEqual([])
  expect(app.shown("w52")).toHaveLength(1)

  localStorage.setItem(key, "not a record")
  expect((await launch()).shown("w52")).toEqual([])
})
