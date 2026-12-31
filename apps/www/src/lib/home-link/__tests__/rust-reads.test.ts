/**
 * @vitest-environment jsdom
 *
 * What Rust Rounds shows of home's, read beside the queue (HERD9,
 * `../rust-reads`): its own requests, whatever the lane is doing, and what
 * they say of the work tracker's open span while the lane sends one.
 */
import type { HomeAnswer, HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { HomeSpan, RoundsStore, WeeksStore } from "@some-ui/rust-rounds"
import {
  keptRounds,
  keptWeeks,
  TALLOWBROOK_WEEK_FILE,
  workSpans,
} from "@some-ui/rust-rounds"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type * as RustSpans from "@/lib/home-link/rust-spans"
import { RUST_PULLS } from "@/lib/rust-rounds/words"

const phone = vi.hoisted(
  (): { storage: KeyedStorage | null; send: HomeCall | null } => ({
    storage: null,
    send: null,
  })
)
vi.mock("@/lib/tenant/storage", async (actual) => ({
  ...(await actual<object>()),
  get browserLocalStorage(): KeyedStorage | null {
    return phone.storage
  },
}))
vi.mock("@/lib/rust-rounds", () => ({
  phoneRounds: (): RoundsStore => keptRounds(phone.storage),
  phoneWeeks: (): WeeksStore => keptWeeks(phone.storage),
}))
vi.mock("@/lib/home-link/index", async (original) => {
  const { INITIAL } = await import("@/lib/home-link/model")
  return {
    ...(await original<object>()),
    homeLink: (): unknown => ({
      read: async (path: string) => ({
        kind: "done",
        value: await phone.send?.("GET", path),
      }),
      getSnapshot: () => INITIAL,
      subscribe: () => (): void => undefined,
    }),
    pairing: (): unknown => ({ kind: "paired", id: PAIRING }),
    LINK_CLOCK: { now: (): number => Date.now() },
  }
})

const PAIRING = "p1"
const WEEK = TALLOWBROOK_WEEK_FILE.id
const AT = "2026-11-19T09:00:00.000Z"
const LATER = "2026-11-19T09:30:00.000Z"

const START = {
  kind: "start",
  id: "a",
  at: AT,
  week: WEEK,
  ticket: "TB-101",
  step: "read",
  exercise: null,
  points: [1],
  device: "Phone",
} as const
const CLOSE = {
  kind: "close",
  id: "a",
  at: LATER,
  stoppedBy: "you",
  answer: "part",
  countedSeconds: 60,
} as const

/** Home, holding the week and the spans it is sent. */
function home(): { send: HomeCall; calls: Array<string>; fails: Set<string> } {
  const calls: Array<string> = []
  const fails = new Set<string>()
  let span: HomeSpan | null = null
  const says = (status: number, body: unknown): HomeAnswer => ({
    status,
    body: JSON.stringify(body),
  })
  const send: HomeCall = (method, path, body) => {
    calls.push(`${method} ${path}`)
    if (fails.has(path.split("?")[0] ?? ""))
      return Promise.resolve(says(500, {}))
    if (path === "/rust-weeks")
      return Promise.resolve(says(200, { weeks: [{ id: WEEK, sha256: "s1" }] }))
    if (path === `/rust-weeks/${WEEK}`)
      return Promise.resolve(
        says(200, {
          id: WEEK,
          sha256: "s1",
          week: TALLOWBROOK_WEEK_FILE,
          tickets: [],
        })
      )
    if (path === "/rust-rounds")
      return Promise.resolve(says(200, { rounds: [] }))
    if (method === "POST") {
      if (path.endsWith("/start")) {
        const { at, kind: _, ...of } = START
        span = { ...of, points: [1], startedAt: at, keptAt: at, closed: null }
      } else if (span !== null) {
        const { kind: _kind, id: _id, ...closed } = CLOSE
        span = { ...span, closed: { ...closed, keptAt: closed.at } }
      }
      expect(typeof body).toBe("string")
      return Promise.resolve(says(201, { change: "added", span }))
    }
    return Promise.resolve(
      says(200, {
        week: WEEK,
        spans: span === null ? [] : [span],
        open: span?.closed === null ? span : null,
      })
    )
  }
  return { send, calls, fails }
}

const spans = (): Promise<typeof RustSpans> =>
  import("@/lib/home-link/rust-spans")

beforeEach(() => {
  vi.resetModules()
  phone.storage = inMemoryStorage()
})

describe("what Rust Rounds shows is read beside the queue (HERD9)", () => {
  it("a pull reads the weeks, the open week's time and the rounds, one request each, and sends nothing", async () => {
    const at = home()
    phone.send = at.send
    workSpans(phone.storage).keep(() => [START])
    const { watchRustScreen } = await import("@/lib/home-link/rust-reads")
    const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
    vi.useFakeTimers({ now: Date.parse(AT), toFake: ["Date"] })
    const stop = watchRustScreen()
    expect(await screenRefreshers.checkAll()).toEqual([])
    stop()
    vi.useRealTimers()
    expect([...at.calls].sort()).toEqual(
      [
        "GET /rust-weeks",
        `GET /rust-weeks/${WEEK}`,
        `GET /rust-work-spans?week=${WEEK}`,
        "GET /rust-rounds",
      ].sort()
    )
    expect(keptWeeks(phone.storage).held().weeks).toHaveLength(1)
  })

  it("reads the weeks from any screen, never the cards' rounds (C3106)", async () => {
    const at = home()
    phone.send = at.send
    const { rustWeeks, watchRustWeeks } =
      await import("@/lib/home-link/rust-reads")
    const stop = watchRustWeeks()
    await rustWeeks.ask()
    stop()
    expect(at.calls).toContain("GET /rust-weeks")
    expect(at.calls).not.toContain("GET /rust-rounds")
  })

  it("names what couldn't be read, and still reads the rest", async () => {
    const at = home()
    at.fails.add("/rust-weeks")
    phone.send = at.send
    const { watchRustScreen } = await import("@/lib/home-link/rust-reads")
    const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
    const stop = watchRustScreen()
    expect(await screenRefreshers.checkAll()).toEqual([RUST_PULLS.weeks])
    stop()
    expect(at.calls).toContain("GET /rust-rounds")
  })
})

describe("the open span, read beside the lane that sends it", () => {
  /** What the phone does between the read going and its answer coming back. */
  const MEANWHILE = {
    nothing: { kept: false, sent: false },
    "a start is kept": { kept: true, sent: false },
    "a start is kept and the lane sends it": { kept: true, sent: true },
  } as const

  it.each(Object.entries(MEANWHILE))(
    "answered late, with %s meanwhile, it never says the span started here isn't open",
    async (_, { kept, sent }) => {
      const at = home()
      const { readRustSpans, sendRustSpans, spansOpenAtHome, homeWeekWork } =
        await spans()
      await readRustSpans(async (method, path) => {
        const said = await at.send(method, path)
        if (kept) workSpans(phone.storage).keep(() => [START])
        if (sent) await sendRustSpans(at.send, phone.storage, PAIRING, WEEK)
        return said
      }, WEEK)
      if (!kept) expect(spansOpenAtHome()).toBeNull()
      else if (!sent) expect(spansOpenAtHome()).toBeUndefined()
      else {
        expect(spansOpenAtHome()).toMatchObject({ id: "a" })
        expect(homeWeekWork(WEEK).spans).toHaveLength(1)
      }
    }
  )

  it("overtaken by something kept and sent, it asks once more and says what home has then", async () => {
    const at = home()
    const { readRustSpans, sendRustSpans, spansOpenAtHome } = await spans()
    const first = vi.fn(async () => {
      workSpans(phone.storage).keep(() => [START])
      at.fails.add("/rust-work-spans")
      // Taken by home, whose word after it doesn't come.
      await sendRustSpans(at.send, phone.storage, PAIRING, WEEK)
      at.fails.clear()
    })
    await readRustSpans(async (method, path) => {
      const said = await at.send(method, path)
      if (first.mock.calls.length === 0) await first()
      return said
    }, WEEK)
    expect(spansOpenAtHome()).toMatchObject({ id: "a" })
  })

  it("a home from before it kept work time has none to tell, and the read is whole", async () => {
    const { readRustSpans, spansOpenAtHome } = await spans()
    const older: HomeCall = () => Promise.resolve({ status: 404, body: "" })
    expect(await readRustSpans(older, WEEK)).toEqual({ kind: "synced" })
    expect(spansOpenAtHome()).toBeUndefined()
  })

  it("while a start waits, it says what the week holds, never what is open", async () => {
    const at = home()
    const { readRustSpans, spansOpenAtHome } = await spans()
    workSpans(phone.storage).keep(() => [START])
    expect(await readRustSpans(at.send, WEEK)).toEqual({ kind: "synced" })
    expect(spansOpenAtHome()).toBeUndefined()
    expect(at.calls).toEqual([`GET /rust-work-spans?week=${WEEK}`])
  })

  it("the lane asks nothing with nothing to send, and reads again after a send whose read didn't come", async () => {
    const at = home()
    const { sendRustSpans, spansOpenAtHome } = await spans()
    const run = (): Promise<unknown> =>
      sendRustSpans(at.send, phone.storage, PAIRING, WEEK)
    await run()
    expect(at.calls).toEqual([])
    workSpans(phone.storage).keep(() => [START, CLOSE])
    at.fails.add("/rust-work-spans")
    expect(await run()).toMatchObject({ kind: "failed" })
    expect(spansOpenAtHome()).toBeUndefined()
    at.fails.clear()
    at.calls.length = 0
    expect(await run()).toEqual({ kind: "synced" })
    expect(at.calls).toEqual([`GET /rust-work-spans?week=${WEEK}`])
    expect(spansOpenAtHome()).toBeNull()
    await run()
    expect(at.calls).toHaveLength(1)
  })
})
