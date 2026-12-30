/**
 * The one pace every request this phone sends home takes a turn on (AD3):
 * `BURST` at once, then one per `MS_PER_REQUEST`, whoever sends it: the
 * person's first, then what a screen brings (HERD9), then the drain's, each
 * waiting for as long as those before it keep coming. Home
 * lets this phone a bucket of `RATE_LIMIT` that refills `RATE_LIMIT` a
 * minute (paulgsc/server `file_host`'s limiter, keyed by the phone's
 * address; 60 by default, two digits on the owner's home). A burst of 20
 * fits under any two-digit bucket home may keep; one each 2 s after that is
 * home's default refill or slower. Where home's is slower still, its `429`
 * empties the burst (`spend`) and says how far short of its refill the
 * pace fell (`Retry-After`, the limiter's exact wait for one more), which
 * the pace then adds between requests: what waits goes at home's own rate
 * or slower, never as a herd,
 * and a drain that needs many requests finishes instead of failing part way
 * each time; its burst shrinks as much as its pace slowed. What it learned
 * lasts `LEARNED_MS`, so a home whose limit was raised is paced at 2 s
 * again by the next day.
 *
 * HERD1 (#3101): the pace is kept across page loads (`PaceMemory`), so
 * closing and opening the app does not hand it a whole burst again: home's
 * bucket did not refill because the app restarted.
 *
 * Its waits are measured on two clocks, and the longer counts (#3491): the
 * page's own (`since`), which only moves forward, and the wall clock. On the
 * wall clock alone, one frozen (Snips Capture's page, at FROZEN_AT) refilled
 * nothing, so the drain waited on its turn for good and every read waiting
 * behind the link with it, and one set back emptied the bucket until it
 * caught up; on the page's own alone, a phone asleep would refill nothing,
 * since that clock stops while home's bucket refills. The wall clock alone
 * dates what is kept across loads, where a page's own clock starts again: a
 * record kept "later" than now reads as kept now. A wall clock that jumped
 * forward, in a page or between loads, refills at most `BURST`, which
 * home's `429` then paces.
 *
 * The person's turns (`urgent`) go ahead of the drain's. So the drain waits
 * while the person's requests keep coming faster than one each 2 s (a long
 * Sync, a video read part by part), for as long as that work lasts; a
 * screen's timed read comes slower (an idea answer's words, every 5 s while
 * its screen shows).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf, writeRecord } from "@some-ui/core-utils"

import type { HomeLinkPorts } from "./contract"

export const BURST = 20
export const MS_PER_REQUEST = 2_000
/** The slowest pace home's `Retry-After` can teach: one each minute. */
const SLOWEST_MS = 60_000
/** How long a pace learned from home's `429` lasts. */
const LEARNED_MS = 24 * 60 * 60 * 1_000

/** What the pace had left, and when: kept across page loads. */
type PaceKept = {
  readonly turns: number
  readonly at: number
  /** The wait between requests home's `429` taught, and when; absent at 2 s. */
  readonly learned?: { readonly ms: number; readonly at: number }
}

/** Where the pace is kept between page loads; null when it can't be. */
export type PaceMemory = {
  readonly read: () => PaceKept | null
  readonly write: (kept: PaceKept) => void
}

export type Pace = {
  /** Resolves true at the request's turn, or false once its side `leave`s. */
  readonly turn: (isUrgent: boolean) => Promise<boolean>
  /**
   * Resolves at the turn of what a screen brings (HERD9): after every urgent
   * one waiting, so a tap never waits on it, and before every other. No side
   * lets go of it: whoever asked looks again at whether it is still to go.
   */
  readonly screenTurn: () => Promise<void>
  /** Lets go of every turn of that side still waiting: each resolves false. */
  readonly leave: (isUrgent: boolean) => void
  /**
   * Home said busy (`429`): its bucket is empty, so nothing is left of the
   * burst; and `waitMs`, home's `Retry-After` when it sent one this phone
   * can read, is how far short of home's refill the pace fell, which it adds
   * between requests from now on, when it is at least `MS_PER_REQUEST`:
   * at most doubling the pace each time, and at most `SLOWEST_MS` apart.
   */
  readonly spend: (waitMs: number | null) => void
}

/** `kept` as this page may trust it: a number of turns from the past. */
function trusted(kept: PaceKept | null, now: number): PaceKept | null {
  if (kept === null) return null
  const { turns, at, learned } = kept
  // JSON reads `1e400` as Infinity.
  if (!Number.isFinite(turns) || !Number.isFinite(at)) return null
  // A clock set back reads as kept just now.
  const trimmed = {
    turns: Math.min(BURST, Math.max(0, turns)),
    at: Math.min(at, now),
  }
  return learned !== undefined &&
    Number.isFinite(learned.ms) &&
    Number.isFinite(learned.at)
    ? {
        ...trimmed,
        learned: { ms: paceOf(learned.ms), at: Math.min(learned.at, now) },
      }
    : trimmed
}

/** `ms` held to what the pace may learn. */
const paceOf = (ms: number): number =>
  Math.min(SLOWEST_MS, Math.max(MS_PER_REQUEST, ms))

/** The wait between requests by what a page kept at `now`: what home taught while it lasts, else 2 s. */
export function paceBy(kept: PaceKept | null, now: number): number {
  const learned = trusted(kept, now)?.learned
  return learned === undefined || now - learned.at >= LEARNED_MS
    ? MS_PER_REQUEST
    : learned.ms
}

export function createPace(
  clock: Pick<HomeLinkPorts, "now" | "since" | "after">,
  memory: PaceMemory | null = null
): Pace {
  const since = clock.since ?? clock.now
  const kept = trusted(memory?.read() ?? null, clock.now())
  let learned = kept?.learned ?? null
  /** The wait between requests now: 2 s, or what home taught and still lasts. */
  const every = (): number => {
    if (learned !== null && clock.now() - learned.at >= LEARNED_MS) {
      learned = null
    }
    return learned?.ms ?? MS_PER_REQUEST
  }
  /**
   * The burst now: `BURST`, or, while home's slower pace lasts, as much
   * smaller as that pace is slower, since home's bucket is too.
   */
  const most = (ms: number): number =>
    Math.max(1, Math.floor((BURST * MS_PER_REQUEST) / ms))
  /** The turns this page starts with: the kept ones, refilled for the wall time since. */
  let turns =
    kept === null
      ? BURST
      : Math.min(most(every()), kept.turns + (clock.now() - kept.at) / every())
  /** When `turns` was last counted, on `since` and on the wall clock. */
  let at = since()
  let atWall = clock.now()
  /** How long since `turns` was last counted: the longer of the two clocks. */
  const recount = (): number => {
    const own = since()
    const wall = clock.now()
    const waited = Math.max(0, own - at, wall - atWall)
    at = own
    atWall = wall
    return waited
  }
  const keep = (): void => {
    const dated = { turns, at: clock.now() }
    memory?.write(learned === null ? dated : { ...dated, learned })
  }
  const urgent: Array<(went: boolean) => void> = []
  const screens: Array<(went: boolean) => void> = []
  const queued: Array<(went: boolean) => void> = []
  let waking = false

  const serve = (): void => {
    const ms = every()
    turns = Math.min(most(ms), turns + recount() / ms)
    while (turns >= 1) {
      const next = urgent.shift() ?? screens.shift() ?? queued.shift()
      if (next === undefined) return
      turns -= 1
      keep()
      next(true)
    }
    if (waking || urgent.length + screens.length + queued.length === 0) return
    waking = true
    clock.after(Math.ceil((1 - turns) * ms), () => {
      waking = false
      serve()
    })
  }

  return {
    turn: (isUrgent) =>
      new Promise((resolve) => {
        ;(isUrgent ? urgent : queued).push(resolve)
        serve()
      }),
    screenTurn: () =>
      new Promise((resolve) => {
        screens.push(() => resolve())
        serve()
      }),
    spend: (waitMs): void => {
      turns = 0
      recount()
      // A wait shorter than `MS_PER_REQUEST` is home's bucket emptied by
      // a burst (this phone's, or another on its address), not a refill
      // slower than the pace: nothing to learn.
      if (waitMs !== null && waitMs >= MS_PER_REQUEST) {
        const now = every()
        const ms = paceOf(now + Math.min(waitMs, now))
        learned = ms > MS_PER_REQUEST ? { ms, at: clock.now() } : null
      }
      keep()
    },
    leave: (isUrgent): void => {
      for (const resolve of (isUrgent ? urgent : queued).splice(0)) {
        resolve(false)
      }
    },
  }
}

const PACE_KEY = "home-link:pace"

/** The pace kept in `storage` (the phone's own); null without one. */
export function storedPace(storage: KeyedStorage | null): PaceMemory | null {
  if (storage === null) return null
  return {
    read: (): PaceKept | null => {
      const parsed = jsonOf(storage.getItem(PACE_KEY) ?? "null")
      if (!isRecord(parsed)) return null
      const { turns, at, learned } = parsed
      if (typeof turns !== "number" || typeof at !== "number") return null
      return isRecord(learned) &&
        typeof learned.ms === "number" &&
        typeof learned.at === "number"
        ? { turns, at, learned: { ms: learned.ms, at: learned.at } }
        : { turns, at }
    },
    // A store that refuses it keeps this page's pace only: a reload then
    // starts it whole (HERD1's Tolerance).
    write: (kept): void => {
      writeRecord(storage, PACE_KEY, JSON.stringify(kept), jsonOf)
    },
  }
}
