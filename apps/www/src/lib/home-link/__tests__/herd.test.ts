/**
 * @vitest-environment jsdom
 *
 * **HERD1: a pull and everything beside it stay within home's limiter**
 * (#3101, epic #3100).
 *
 * - _Claim:_ in `lib/home-link`, no ordering of pulls, the app coming
 *   back, the network coming back, a lane's watch mounted again and edits
 *   on the phone, on a fast or a slow phone, sends home anything while a
 *   `429`'s `Retry-After` lasts, or more than one request each pace after
 *   it; against a limiter the pace fits, none is refused; a moment that
 *   changed nothing on the phone and lands while a lane's run is under way
 *   joins that run rather than asking another; and once left alone, no lane
 *   is still running and the link is idle, so the next pull starts afresh;
 *   and whatever the page's wall clock does (stand still, go back, jump
 *   forward), the pace grants a turn each pace on the page's own clock, so
 *   no wait for a turn lasts for good (#3491).
 * - _Family:_ every ordering of three of pull, app back in front, network
 *   back, watch remounted, edit and five seconds passing (two against
 *   home's smallest two-digit limiter); each answer at once or 3 s after its
 *   request (device and WebView speed: the S21 Ultra against the S26, as a
 *   delay the test sets, never the machine's); home's limiter at
 *   `RATE_LIMIT` 10, 60, and one the pace fits; moves 500 ms apart, quicker
 *   than a slow phone's runs; the page reopened before home's bucket
 *   refilled (`pace.test.ts`); the wall clock frozen, set back or jumped
 *   forward, within a page (`link-clock.test.ts`) and between page loads
 *   (`pace.test.ts`); the page's own clock stopped while the wall clock
 *   moves on (a phone asleep, `link-clock.test.ts`).
 * - _Proof:_ this file, over the real link, lanes, watches, pull and pace
 *   against home's GCRA limiter on a fake clock; `pace.test.ts` for the
 *   burst, the `429`'s spend and the pace kept across page loads, on any
 *   wall clock; `link-clock.test.ts` for the real link's requests while its
 *   wall clock stands still, goes back or jumps;
 *   `kept.test.ts` for a pull joining a run; `away.test.ts` for a pull
 *   keeping AW1's tries; `pull-refresh/__tests__/refreshers.test.ts` for
 *   one refresher asked once a pull however many screens hold it.
 * - _Tolerance:_ the pace learns home's limit only from its `429`, so the
 *   first burst against a home whose limit is under `BURST` is refused in
 *   part, once a day at most; a store that refuses the pace's record starts
 *   it whole on the next page load; a wall clock that jumped forward, in a
 *   page or between page loads, refills the pace as if that time had
 *   passed, at most `BURST`, which home's `429` then paces; requests outside this phone's
 *   app (its Chrome on home's pages) share home's bucket and are not paced
 *   here.
 *
 * **HERD5: pulls one after another cost home about one read** (#4569).
 *
 * - _Claim:_ on the phone, a pull reads nothing again that home answered in
 *   the `FRESH_MS` before it, and nor do the app and the network coming back
 *   (#4572): no lane that got in step and whose record hasn't changed here
 *   since (but on a return, one that can't say all it holds: recordings, Jobs,
 *   Rust Rounds), no query read over
 *   the network, no screen's refresher that says its read `stands`, and on
 *   a return nothing an open screen read of its own (`./home-copy`'s `watch`,
 *   Clock's season and sittings), nor whether home works with this build
 *   (`serves-model.ts`) or knows this phone (`standing.ts`, RN1); so
 *   pulls in a row read each once every `FRESH_MS` at most. It still reads
 *   what was never read, what couldn't be read, a lane whose record changed
 *   on this phone, for a return an open screen's own copy, once, as its last
 *   read stops answering (another phone may have moved it since), and every
 *   screen read from before this phone last wrote
 *   to home or changed homes; and a pull answered so ends as one that read.
 * - _Family:_ runs of pulls, and of the app and the network coming back, each
 *   after the last ended, by the time between
 *   them (at once, 1 s, 5 s, past `FRESH_MS`); each answer at once or 3 s
 *   after its request; what a screen reads by (the lanes, a query, a
 *   refresher); what came between two pulls (nothing, an edit, a write to
 *   home before, during or after a read, one read failing, a pull let go of
 *   with its reads still out, the clock set back).
 * - _Proof:_ the "(HERD5)" cases here, over the real link, lanes, pace,
 *   query cache and refreshers; in `pull-refresh/__tests__/refreshers.test.ts`
 *   and `reads.test.ts` for each rule by itself; in `runtime.test.ts` for
 *   the link telling each write; and `@some-ui/soundbites`'
 *   `lib/__tests__/refresh.test.ts` for a read that no longer stands. Of a
 *   return: `home-copy.test.ts`, `moved.test.ts`, `serves.test.ts`,
 *   `standing.test.ts`, and Clock's `season-home.test.ts` and
 *   `sittings-home.test.ts`.
 * - _Tolerance:_ what home, or another phone, changed by itself in those
 *   `FRESH_MS` shows on the first pull after them (C3103); a refresher that
 *   doesn't say `stands` is asked by every pull; a wall clock that stands
 *   still keeps a read fresh for as long as it does, and one set back for as much
 *   longer; a lane's run already
 *   reading when a tap wrote to home answers for those `FRESH_MS`; what the
 *   other phone read aloud meanwhile shows once `FRESH_MS` have passed; a home
 *   updated in them is heard at the next return after; a late read home
 *   doesn't answer waits for the next return; Korean's two lists are asked
 *   for on each return while Korean is open; and what the recordings' lane
 *   reads of home as it runs, Studio's videos there and which takes Drive
 *   has, is read again on a return once `FRESH_MS` have passed, and may be up
 *   to twice that old at a pull, since a run that found it fresh counts as in
 *   step; and a Jobs record that has yet to read all home holds asks on each
 *   return.
 */
import type { FakeClock } from "@/test-support/fake-clock"
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer, HomeExchanged } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
import {
  onlineManager,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLink } from "@/lib/home-link/contract"
import type { Kept } from "@/lib/home-link/kept-runtime"
import { createKept, laneExchange } from "@/lib/home-link/kept-runtime"
import { watchKept } from "@/lib/home-link/kept-watch"
import type { Lane, LaneId } from "@/lib/home-link/lanes"
import { busyNow } from "@/lib/home-link/lanes"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"
import { drainStopping } from "@/lib/home-link/model"
import { BURST, MS_PER_REQUEST } from "@/lib/home-link/pace"
import { homeRefresher } from "@/lib/home-link/pull"
import { createHomeLink } from "@/lib/home-link/runtime"
import { onHidden } from "@/lib/home-link/visibility"
import type { CheckEnd } from "@/lib/pull-refresh/model"
import { CHECK_MS, FRESH_MS } from "@/lib/pull-refresh/policy"
import { readsOnScreen } from "@/lib/pull-refresh/reads"
import { createRefreshers } from "@/lib/pull-refresh/refreshers"
import { followWrites } from "@/lib/pull-refresh/written"

const BASE = "https://home.example/api/v1"

const held = vi.hoisted(
  (): { link: HomeLink | null; clock: FakeClock | null } => ({
    link: null,
    clock: null,
  })
)

function theLink(): HomeLink {
  if (held.link === null) throw new Error("no link made yet")
  return held.link
}

vi.mock("@/lib/home-link/index", async () => {
  const { pairingIn } = await import("@/lib/home-link/model")
  return {
    homeLink: theLink,
    pairing: (state?: HomeLinkState): Pairing =>
      pairingIn(state ?? theLink().getSnapshot()),
    LINK_CLOCK: {
      now: (): number => held.clock?.now() ?? 0,
      after: (ms: number, run: () => void): (() => void) =>
        held.clock?.after(ms, run) ?? ((): void => undefined),
    },
  }
})

/** Whether the app is in front: a trip home sets it hidden (HERD4). */
let front: DocumentVisibilityState = "visible"

beforeAll(() => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => front,
  })
})

const stops: Array<() => void> = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  held.link = null
  held.clock = null
  front = "visible"
  vi.restoreAllMocks()
})

/** Home's limiter: `size` at once, one back each `refillMs`. */
type Limiter = { readonly size: number; readonly refillMs: number }

/** The default, `RATE_LIMIT=60`, and the smallest two-digit one, `10`. */
const AT_60: Limiter = { size: 60, refillMs: 1_000 }
const AT_10: Limiter = { size: 10, refillMs: 6_000 }
/** One the pace fits exactly: no burst or refill of the phone's outruns it. */
const AT_PACE: Limiter = { size: BURST, refillMs: MS_PER_REQUEST }

type Sent = {
  readonly at: number
  readonly status: number
  readonly path: string
  retryAfter: number
}

type Home = {
  readonly sent: Array<Sent>
  readonly clock: FakeClock
  /** The paths home fails at (a `500`) while they are here. */
  readonly failing: Set<string>
}

/** A paired link to home behind `limiter`, answering each request `latencyMs` after it went. */
async function pairedHome(
  limiter: Limiter,
  latencyMs: number,
  onWrite?: (path: string) => void
): Promise<Home> {
  const sent: Array<Sent> = []
  const failing = new Set<string>()
  const clock = fakeClock()
  held.clock = clock
  let tokens = limiter.size
  let filled = 0
  held.link = createHomeLink({
    credential: {
      read: () =>
        Promise.resolve({
          record: JSON.stringify({ base: BASE, token: "t", id: "p" }),
          lost: false,
        }),
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    },
    request: (call: HomeRequest): Promise<HomeAnswer> => {
      const path = call.url.slice(BASE.length)
      const now = clock.now()
      tokens = Math.min(
        limiter.size,
        tokens + (now - filled) / limiter.refillMs
      )
      filled = now
      let answer: HomeAnswer
      if (tokens >= 1) {
        tokens -= 1
        answer = { status: failing.has(path) ? 500 : 200, body: "{}" }
      } else {
        const wait = Math.max(
          1,
          Math.ceil(((1 - tokens) * limiter.refillMs) / 1_000)
        )
        answer = { status: 429, body: "", retryAfter: String(wait) }
      }
      sent.push({
        at: now,
        status: answer.status,
        path,
        retryAfter: answer.status === 429 ? Number(answer.retryAfter) : 0,
      })
      if (latencyMs === 0) return Promise.resolve(answer)
      return new Promise((resolve) =>
        clock.after(latencyMs, () => resolve(answer))
      )
    },
    onHidden: (listener) => onHidden(listener),
    now: clock.now,
    after: clock.after,
    ...(onWrite === undefined ? {} : { onWrite }),
  })
  await held.link.load()
  return { sent, clock, failing }
}

type Watched = {
  readonly id: LaneId
  readonly kept: Kept
  /** How many runs this lane has made. */
  readonly runs: () => number
  /** Changes what the lane would send, as an edit on the phone does. */
  readonly edit: (by?: number) => void
  /** Its watch unmounted and mounted again, as aph's screens are. */
  readonly remount: () => void
}

/** A lane whose run reads home `reads` times, its watch started. */
function watchedLane(id: LaneId, reads: number, saysAll = true): Watched {
  let revision = 0
  let runs = 0
  const listeners = new Set<() => void>()
  const lane: Lane = {
    id,
    urgency: () => "awaited",
    exchange: async (send): Promise<HomeExchanged> => {
      runs += 1
      for (let n = 0; n < reads; n += 1) {
        const answer = await send("GET", `/${id}/${String(n)}`)
        if (answer.status !== 200) return { kind: "failed", why: "other" }
      }
      return { kind: "synced" }
    },
    revision: () => revision,
    ...(saysAll ? { whole: () => revision } : {}),
    subscribe: (listener) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    useCounts: () => {
      throw new Error("not shown here")
    },
  }
  const kept = createKept({
    exchange: laneExchange(lane, (): Pairing => ({ kind: "paired", id: "p" })),
    keep: (run) => theLink().drain(run),
    pairing: (): Pairing => ({ kind: "paired", id: "p" }),
    homeBusy: busyNow,
    stopping: () => drainStopping(theLink().getSnapshot()),
    inFront: () => document.visibilityState === "visible",
    now: () => held.clock?.now() ?? 0,
  })
  let unwatch = watchKept(lane, kept)
  stops.push(() => unwatch())
  return {
    id,
    kept,
    runs: () => runs,
    edit: (by = 1): void => {
      revision += by
      for (const listener of listeners) listener()
    },
    remount: (): void => {
      unwatch()
      unwatch = watchKept(lane, kept)
    },
  }
}

/** The six lanes, practice reading home most to plan (`./drain`). */
function sixLanes(): Array<Watched> {
  return [
    watchedLane("practice", 9),
    watchedLane("aph", 2),
    watchedLane("jobs", 2),
    watchedLane("voice", 2),
    watchedLane("rust-rounds", 2),
    watchedLane("app-events", 1),
  ]
}

/** What one run of each of `sixLanes` reads. */
const READS = 9 + 2 + 2 + 2 + 2 + 1

/**
 * Lets every answer and continuation due now run: a macrotask turn runs only
 * once every microtask queued before it has (nothing here waits on a real
 * timer; every one is the fake clock's).
 */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/** Moves the clock on by `ms`, running what falls due on the way and nothing after. */
async function pass(clock: FakeClock, ms: number): Promise<void> {
  const until = clock.now() + ms
  await flush()
  for (
    let due = clock.nextAt();
    due !== null && due <= until;
    due = clock.nextAt()
  ) {
    clock.next()
    await flush()
  }
  clock.pass(until - clock.now())
  await flush()
}

/**
 * Runs every timer until nothing waits: the page left alone, for at most
 * `QUIET_MS`, past which whatever still runs is a herd that never ends
 * (`expectSettled` then says so).
 */
async function quiet(clock: FakeClock): Promise<void> {
  const end = clock.now() + QUIET_MS
  await flush()
  while (clock.now() < end && clock.next()) await flush()
}

/** Long enough for six lanes' reads at one each minute, the slowest pace. */
const QUIET_MS = 30 * 60 * 1_000

/**
 * Home's limiter was respected as the pace promises: after each `429`,
 * nothing until its `Retry-After` has passed, and the `n`th request after
 * it no sooner than `n` paces on (the burst emptied, HERD1).
 */
function expectPaced(sent: ReadonlyArray<Sent>): void {
  sent.forEach((busy, i) => {
    if (busy.status !== 429) return
    const after = sent.slice(i + 1).filter(({ at }) => at > busy.at)
    for (const [n, request] of after.entries()) {
      expect(request.at).toBeGreaterThanOrEqual(
        busy.at + busy.retryAfter * 1_000
      )
      expect(request.at).toBeGreaterThanOrEqual(
        busy.at + (n + 1) * MS_PER_REQUEST
      )
    }
  })
}

/** Nothing is left running or held: the next pull starts afresh. */
function expectSettled(lanes: ReadonlyArray<Watched>): void {
  expect(lanes.filter(({ kept }) => kept.getSnapshot().running)).toEqual([])
  expect(theLink().getSnapshot().activity.kind).toBe("idle")
  expect(theLink().getSnapshot().drain.kind).toBe("idle")
}

type Move = "pull" | "front" | "online" | "remount" | "edit" | "wait"
const MOVES: ReadonlyArray<Move> = [
  "pull",
  "front",
  "online",
  "remount",
  "edit",
  "wait",
]

function* orderings(n: number): Generator<ReadonlyArray<Move>> {
  if (n === 0) {
    yield []
    return
  }
  for (const rest of orderings(n - 1)) {
    for (const move of MOVES) yield [...rest, move]
  }
}

/** A slow phone (the S21 Ultra) or home: each answer comes this long after its request. */
const SLOW_MS = 3_000
/** How long apart the moves come: the finger is quicker than a slow phone. */
const MOVE_MS = 500

async function play(
  order: ReadonlyArray<Move>,
  limiter: Limiter,
  latencyMs: number
): Promise<{ home: Home; lanes: Array<Watched> }> {
  const home = await pairedHome(limiter, latencyMs)
  const lanes = sixLanes()
  const pull = homeRefresher({
    watched: () => new Set(lanes.map(({ kept }) => kept)),
    doc: document,
  })
  for (const move of order) {
    switch (move) {
      case "pull": {
        void pull.checkAgain().catch(() => undefined)
        break
      }
      case "front": {
        document.dispatchEvent(new Event("visibilitychange"))
        break
      }
      case "online": {
        window.dispatchEvent(new Event("online"))
        break
      }
      case "remount": {
        lanes[1]?.remount()
        break
      }
      case "edit": {
        lanes[0]?.edit()
        break
      }
      case "wait": {
        await pass(home.clock, 5_000)
        break
      }
      default: {
        assertNever(move)
      }
    }
    await pass(home.clock, MOVE_MS)
  }
  await quiet(home.clock)
  return { home, lanes }
}

describe("a pull and everything beside it, against home's limiter (HERD1)", () => {
  // Every ordering of three moves (6^3 = 216) on a fast and a slow phone
  // against a limiter the pace fits, and of two (36) against home's
  // smallest two-digit one, whose 429s make each a long stretch of time.
  it(
    "never sends home anything while its Retry-After lasts, paces what follows, and leaves nothing running",
    { timeout: 120_000 },
    async () => {
      for (const [limiter, depth] of [
        [AT_PACE, 3],
        [AT_10, 2],
      ] as const) {
        for (const latencyMs of [0, SLOW_MS]) {
          for (const order of orderings(depth)) {
            const { home, lanes } = await play(order, limiter, latencyMs)
            expectPaced(home.sent)
            if (limiter === AT_PACE) {
              expect(home.sent.filter(({ status }) => status === 429)).toEqual(
                []
              )
            } else {
              // Some were refused, and every lane still got through.
              expect(
                lanes.every(
                  ({ kept }) => kept.getSnapshot().last?.kind === "synced"
                )
              ).toBe(true)
            }
            expectSettled(lanes)
            for (const stop of stops.splice(0)) stop()
          }
        }
      }
    }
  )

  it("sends no 429's worth at home's default, however many pulls come", async () => {
    const { home } = await play(
      ["pull", "pull", "front", "pull", "online", "pull"],
      AT_60,
      SLOW_MS
    )
    expect(home.sent.filter(({ status }) => status === 429)).toEqual([])
  })
})

describe("a moment that lands while a lane's run is under way joins it (HERD1)", () => {
  for (const [move, act] of [
    [
      "the app coming back",
      (): void => {
        document.dispatchEvent(new Event("visibilitychange"))
      },
    ],
    [
      "the network coming back",
      (): void => {
        window.dispatchEvent(new Event("online"))
      },
    ],
  ] as const) {
    it(`${move}, on a slow phone: each lane runs once`, async () => {
      const home = await pairedHome(AT_60, SLOW_MS)
      const lanes = sixLanes()
      await pass(home.clock, MOVE_MS)
      act()
      await quiet(home.clock)
      expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 1, 1, 1, 1])
      expect(home.sent).toHaveLength(READS)
    })
  }

  it("a watch mounted again, on a slow phone: its lane runs once", async () => {
    const home = await pairedHome(AT_60, SLOW_MS)
    const lanes = sixLanes()
    await pass(home.clock, MOVE_MS)
    lanes[1]?.remount()
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 1, 1, 1, 1])
  })

  it("the app coming back and a pull right after, on a slow phone: each lane runs once, and the pull hears those runs", async () => {
    const home = await pairedHome(AT_60, SLOW_MS)
    const lanes = sixLanes()
    const pull = homeRefresher({
      watched: () => new Set(lanes.map(({ kept }) => kept)),
      doc: document,
    })
    document.dispatchEvent(new Event("visibilitychange"))
    await pass(home.clock, MOVE_MS)
    const checked = pull.checkAgain()
    await quiet(home.clock)
    await expect(checked).resolves.toBeUndefined()
    expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 1, 1, 1, 1])
    expect(home.sent).toHaveLength(READS)
  })

  it("an edit while its lane runs still asks one run after it: the change may have been missed", async () => {
    const home = await pairedHome(AT_60, SLOW_MS)
    const lanes = sixLanes()
    await pass(home.clock, MOVE_MS)
    lanes[0]?.edit()
    lanes[0]?.edit()
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([2, 1, 1, 1, 1, 1])
  })

  it("a trip home while a pull's runs are out, on a slow home: each lane is read through once the app is back, and none twice (HERD4)", async () => {
    const home = await pairedHome(AT_60, 6_000)
    const lanes = sixLanes()
    await quiet(home.clock)
    const before = lanes.map((lane) => lane.runs())
    const sentBefore = home.sent.length
    const pull = homeRefresher({
      watched: () => new Set(lanes.map(({ kept }) => kept)),
      doc: document,
    })
    void pull.checkAgain().catch(() => undefined)
    await pass(home.clock, 1_000)
    front = "hidden"
    document.dispatchEvent(new Event("visibilitychange"))
    await pass(home.clock, 1_000)
    front = "visible"
    document.dispatchEvent(new Event("visibilitychange"))
    await quiet(home.clock)
    // The lane the trip stopped runs again; every other lane runs once.
    expect(lanes.map((lane, i) => lane.runs() - (before[i] ?? 0))).toEqual([
      2, 1, 1, 1, 1, 1,
    ])
    // One read-through, and the one request the stopped run had out.
    expect(home.sent.length - sentBefore).toBe(READS + 1)
    expect(
      lanes.every(({ kept }) => kept.getSnapshot().last?.kind === "synced")
    ).toBe(true)
    expectSettled(lanes)
  })

  it("a pull with nothing running, nor just run, asks each lane once, one after another", async () => {
    const home = await pairedHome(AT_60, 0)
    const lanes = sixLanes()
    await quiet(home.clock)
    await pass(home.clock, FRESH_MS)
    const pull = homeRefresher({
      watched: () => new Set(lanes.map(({ kept }) => kept)),
      doc: document,
    })
    const checked = pull.checkAgain()
    await quiet(home.clock)
    await expect(checked).resolves.toBeUndefined()
    expect(lanes.map((lane) => lane.runs())).toEqual([2, 2, 2, 2, 2, 2])
  })
})

describe("LF1: a lane turned away is asked again, however soon the link frees", () => {
  for (const first of ["sooner", "later"] as const)
    for (const others of [1, 2] as const)
      it(`asked at any point as another's run ends, watched ${first}, ${String(others)} at once`, async () => {
        // Each of the steps in which a run's end reaches the link and lanes.
        for (let steps = 0; steps <= 40; steps += 1) {
          const { clock } = await pairedHome(AT_60, 1_000)
          const more = (): ReadonlyArray<Watched> =>
            (["practice", "clock"] as const)
              .slice(0, others)
              .map((id) => watchedLane(id, 1))
          const early = first === "sooner" ? more() : null
          const running = watchedLane("jobs", 1)
          const changed = early ?? more()
          await quiet(clock)
          running.edit()
          await flush()
          clock.next()
          for (let n = 0; n < steps; n += 1) await Promise.resolve()
          for (const lane of changed) lane.edit()
          await quiet(clock)
          for (const lane of changed) {
            expect(lane.runs(), `${String(steps)} steps on`).toBe(2)
            expect(lane.kept.getSnapshot().last?.kind).toBe("synced")
          }
          expectSettled([running, ...changed])
          for (const stop of stops.splice(0)) stop()
        }
      })
})

describe("the app and the network coming back, again and again (HERD5, #4572)", () => {
  const BACK = {
    front: (): void => {
      front = "hidden"
      document.dispatchEvent(new Event("visibilitychange"))
      front = "visible"
      document.dispatchEvent(new Event("visibilitychange"))
    },
    online: (): void => {
      window.dispatchEvent(new Event("online"))
    },
  } as const

  for (const latencyMs of [0, SLOW_MS])
    for (const moves of [
      ["front", "front", "front"],
      ["online", "front", "online"],
    ] as const)
      it(`${moves.join(", ")}, each after the last ended, home answering in ${String(latencyMs)} ms: each lane is read once, and again after FRESH_MS`, async () => {
        const home = await pairedHome(AT_60, latencyMs)
        const lanes = sixLanes()
        await quiet(home.clock)
        for (const move of moves) {
          BACK[move]()
          await quiet(home.clock)
        }
        // On a slow phone the first lane's run may be past FRESH_MS already.
        expect(home.sent.length).toBeLessThan(READS * 2)
        if (latencyMs === 0)
          expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 1, 1, 1, 1])
        const before = lanes.map((lane) => lane.runs())
        await pass(home.clock, 2 * FRESH_MS)
        BACK.front()
        await quiet(home.clock)
        expect(lanes.map((lane, i) => lane.runs() - (before[i] ?? 0))).toEqual([
          1, 1, 1, 1, 1, 1,
        ])
      })

  it("runs the lane whose record changed while the app was away, and no other", async () => {
    const home = await pairedHome(AT_60, 0)
    const lanes = sixLanes()
    await quiet(home.clock)
    front = "hidden"
    document.dispatchEvent(new Event("visibilitychange"))
    lanes[2]?.edit()
    await quiet(home.clock)
    front = "visible"
    document.dispatchEvent(new Event("visibilitychange"))
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 2, 1, 1, 1])
  })

  it("runs the lane whose record changed and changed back while the app was away", async () => {
    const home = await pairedHome(AT_60, 0)
    const lanes = sixLanes()
    await quiet(home.clock)
    front = "hidden"
    document.dispatchEvent(new Event("visibilitychange"))
    lanes[2]?.edit()
    lanes[2]?.edit(-1)
    await quiet(home.clock)
    front = "visible"
    document.dispatchEvent(new Event("visibilitychange"))
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 2, 1, 1, 1])
  })

  it("runs a lane whose record can't say all it holds, each time", async () => {
    const home = await pairedHome(AT_60, 0)
    const lanes = [watchedLane("voice", 1, false), watchedLane("jobs", 1)]
    await quiet(home.clock)
    BACK.front()
    await quiet(home.clock)
    BACK.online()
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([3, 1])
  })

  it("the lanes of recordings, Jobs and Rust Rounds are such ones", async () => {
    const { voiceLane } = await import("@/lib/home-link/voice")
    const { jobsLane } = await import("@/lib/home-link/jobs")
    const { rustRoundsLane } = await import("@/lib/home-link/rust-rounds")
    for (const lane of [voiceLane, jobsLane, rustRoundsLane])
      expect(lane.whole).toBeUndefined()
  })

  it("runs a lane turned away for another's run, changed while the app was away (LF1)", async () => {
    const home = await pairedHome(AT_60, SLOW_MS)
    const [first, second] = [watchedLane("jobs", 1), watchedLane("clock", 1)]
    await quiet(home.clock)
    first.edit()
    second.edit()
    await flush()
    expect(second.kept.getSnapshot().last?.kind).toBe("busy")
    front = "hidden"
    document.dispatchEvent(new Event("visibilitychange"))
    second.edit()
    await quiet(home.clock)
    const before = second.runs()
    front = "visible"
    document.dispatchEvent(new Event("visibilitychange"))
    await quiet(home.clock)
    expect(second.runs()).toBe(before + 1)
    expect(second.kept.getSnapshot().last?.kind).toBe("synced")
  })

  it("runs a lane that didn't get in step, however soon the app is back", async () => {
    const home = await pairedHome(AT_60, 0)
    home.failing.add("/jobs/0")
    const lanes = sixLanes()
    await quiet(home.clock)
    home.failing.clear()
    BACK.front()
    await quiet(home.clock)
    expect(lanes.map((lane) => lane.runs())).toEqual([1, 1, 2, 1, 1, 1])
    expect(lanes[2]?.kept.getSnapshot().last?.kind).toBe("synced")
  })
})

describe("pulls one after another, on a screen with reads of its own (HERD5)", () => {
  const QUERY = "/renders"
  const SCREEN = "/feeds/call/episodes"
  const LANE = "/practice/0"

  type Pulled = {
    readonly home: Home
    readonly lanes: ReadonlyArray<Watched>
    /** One pull, as the page makes it: how it ended, at its deadline if nothing did. */
    readonly pull: () => Promise<CheckEnd | "late">
    /** A pull whose check is let go of `afterMs` on ("Not now"). */
    readonly pullLetGo: (afterMs: number) => Promise<void>
    /** A tap's write to home. */
    readonly write: () => Promise<void>
    /** The times home was asked `path`. */
    readonly asked: (path: string) => ReadonlyArray<number>
  }

  /** A screen in front, its lanes, its query and its own reader all read once. */
  async function screenAtHome(latencyMs: number): Promise<Pulled> {
    const refreshers = createRefreshers(() => held.clock?.now() ?? 0)
    const home = await pairedHome(AT_60, latencyMs, refreshers.changed)
    const { clock, sent } = home
    vi.spyOn(Date, "now").mockImplementation(clock.now)
    onlineManager.setOnline(true)
    const lanes = sixLanes()

    /** One request as a screen's read or a tap makes it: asked again while the link is busy. */
    const keep = async (
      method: "GET" | "POST",
      path: string
    ): Promise<HomeAnswer> => {
      for (;;) {
        const run = await theLink().keep((send) => send(method, path))
        if (run.kind === "done") return run.value
        await new Promise<void>((resolve) => clock.after(1_000, resolve))
      }
    }
    const read = async (path: string): Promise<string> => {
      const { status, body } = await keep("GET", path)
      if (status !== 200) throw new Error("home couldn't say")
      return body
    }

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    const observer = new QueryObserver(client, {
      queryKey: ["renders"],
      queryFn: (): Promise<string> => read(QUERY),
      networkMode: "online",
      staleTime: Infinity,
    })
    let stands = false
    stops.push(
      followWrites(client.getQueryCache(), refreshers),
      observer.subscribe(() => undefined),
      refreshers.register(
        homeRefresher({
          watched: () => new Set(lanes.map(({ kept }) => kept)),
          doc: document,
        })
      ),
      refreshers.register({
        what: "the videos",
        checkAgain: async (): Promise<void> => {
          stands = false
          await read(SCREEN)
          stands = true
        },
        stands: () => stands,
      })
    )
    const { readAgain } = readsOnScreen(
      client,
      {
        invalidate: () => Promise.resolve(),
        subscribe: () => (): void => undefined,
      },
      onlineManager,
      refreshers
    )
    await quiet(clock)
    // As if the screen had been open a while: nothing on it was just read.
    await pass(clock, FRESH_MS)
    sent.splice(0)

    const pullFor = async (ms: number): Promise<CheckEnd | "late"> => {
      const ended: { how: CheckEnd | null } = { how: null }
      void readAgain().then((how) => {
        ended.how = how
      })
      const until = clock.now() + ms
      await flush()
      while (ended.how === null && clock.now() < until) {
        await pass(
          clock,
          Math.min(until, clock.nextAt() ?? until) - clock.now()
        )
      }
      return ended.how ?? "late"
    }
    return {
      home,
      lanes,
      pull: () => pullFor(CHECK_MS),
      pullLetGo: async (afterMs): Promise<void> => {
        await pullFor(afterMs)
      },
      write: async (): Promise<void> => {
        void keep("POST", "/tap")
        await pass(clock, 5_000)
      },
      asked: (path) =>
        sent.filter((each) => each.path === path).map(({ at }) => at),
    }
  }

  /** Every path one read of the screen asks home, once. */
  const READ_ONCE = READS + 2

  for (const [phone, latencyMs] of [
    ["a fast phone", 0],
    ["a slow phone", SLOW_MS],
  ] as const) {
    for (const gapMs of [0, 1_000, 5_000, FRESH_MS + 1_000]) {
      it(`ten pulls ${String(gapMs)} ms apart on ${phone}: nothing is asked twice in ${String(FRESH_MS)} ms, and home is never busy`, async () => {
        const { home, lanes, pull } = await screenAtHome(latencyMs)
        const ends: Array<CheckEnd | "late"> = []
        const started = home.clock.now()
        for (let n = 0; n < 10; n += 1) {
          ends.push(await pull())
          await pass(home.clock, gapMs)
        }
        const tookMs = home.clock.now() - started
        await quiet(home.clock)
        const times = new Map<string, Array<number>>()
        for (const { path, at, status } of home.sent) {
          expect(status).toBe(200)
          times.set(path, [...(times.get(path) ?? []), at])
        }
        expect(times.size).toBe(READ_ONCE)
        for (const at of times.values()) {
          at.slice(1).forEach((each, i) => {
            expect(each - (at[i] ?? 0)).toBeGreaterThanOrEqual(FRESH_MS)
          })
        }
        expect(home.sent.length).toBeLessThanOrEqual(
          READ_ONCE * (1 + Math.floor(tookMs / FRESH_MS))
        )
        if (gapMs > FRESH_MS) {
          // Pulls that aren't in a row each read home.
          expect(times.get(QUERY)).toHaveLength(10)
        }
        // Past one read's worth, what's old again waits on the pace.
        if (latencyMs === 0 && tookMs < FRESH_MS) {
          expect(new Set(ends.map((end) => JSON.stringify(end)))).toEqual(
            new Set(['{"kind":"read"}'])
          )
        }
        expectSettled(lanes)
      })
    }
  }

  it("an edit on the phone runs its lane alone, and the next pull waits on that run", async () => {
    const { home, lanes, pull, asked } = await screenAtHome(0)
    await pull()
    const runs = lanes.map((lane) => lane.runs())
    lanes[1]?.edit()
    await pull()
    await quiet(home.clock)
    expect(lanes.map((lane, i) => lane.runs() - (runs[i] ?? 0))).toEqual([
      0, 1, 0, 0, 0, 0,
    ])
    expect(asked(QUERY)).toHaveLength(1)
  })

  it("a tap's write to home has the next pull read the screen again, once", async () => {
    const { pull, write, asked } = await screenAtHome(0)
    await pull()
    await write()
    await pull()
    await pull()
    expect([asked(QUERY), asked(SCREEN)].map((at) => at.length)).toEqual([2, 2])
    expect(asked(LANE)).toHaveLength(1)
  })

  it.each([QUERY, SCREEN, LANE])(
    "asks %s again when it couldn't be read, says so each time, and leaves what was read",
    async (path) => {
      const { home, pull, asked } = await screenAtHome(0)
      home.failing.add(path)
      expect(await pull()).toMatchObject({ kind: "unread" })
      expect(await pull()).toMatchObject({ kind: "unread" })
      expect(asked(path)).toHaveLength(2)
      home.failing.clear()
      expect(await pull()).toEqual({ kind: "read" })
      expect(await pull()).toEqual({ kind: "read" })
      expect(asked(path)).toHaveLength(3)
      for (const other of [QUERY, SCREEN, LANE, "/app-events/0"]) {
        if (other !== path) expect(asked(other)).toHaveLength(1)
      }
    }
  )

  it("pulls let go of while their reads are out join them", async () => {
    const { home, pull, pullLetGo } = await screenAtHome(SLOW_MS)
    await pullLetGo(1_000)
    await pullLetGo(1_000)
    await pull()
    await quiet(home.clock)
    expect(home.sent).toHaveLength(READ_ONCE)
  })
})
