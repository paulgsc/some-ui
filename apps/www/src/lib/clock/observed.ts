/**
 * What happened at a minute (#3703, CLK1), from what was recorded and said.
 * In order, the first that holds:
 *
 * 1. a session a practice app recorded, covering the minute;
 * 2. a span said afterwards (`until` set) covering it, the latest said winning
 *    (by `recordedAt`, then `seq`);
 * 3. a live check-in still running: started at or before the minute, and not
 *    yet ended by a later live check-in, a recorded session, a fact boundary
 *    or its cap;
 * 4. a fact (a shift, the drive, a game, an event), which needs no check-in
 *    (C1769);
 * 5. nothing: not said.
 *
 * Pure. `World` carries the time "now"; nothing reads a clock.
 */
import { plan } from "@/lib/clock/plan"
import type { ClockPolicy } from "@/lib/clock/policy"
import type {
  Cell,
  CheckIn,
  Day,
  DayPlan,
  Facts,
  Happened,
  Minute,
  Recorded,
} from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"

export type World = {
  readonly facts: Facts
  readonly happened: Happened
  readonly policy: ClockPolicy
  readonly now: Minute
}

export type Observed =
  | { readonly src: "practice"; readonly recorded: Recorded }
  | { readonly src: "said"; readonly checkIn: CheckIn }
  | { readonly src: "fact"; readonly cell: Extract<Cell, { k: "fact" }> }
  | { readonly src: "none" }

const dayOf = (m: Minute): Day => Math.floor(m / DAY)

/** The facts as they stand now (a corrected shift, a new event), one day at a time. */
export function liveFacts(world: World): (m: Minute) => Observed {
  const days = new Map<Day, DayPlan>()
  const of = (day: Day): DayPlan => {
    let p = days.get(day)
    if (p === undefined) {
      p = plan(day, world.facts, world.policy)
      days.set(day, p)
    }
    return p
  }
  return (m) => {
    const c = of(dayOf(m))[Math.floor((m - dayOf(m) * DAY) / STEP)] ?? null
    return c !== null && c.k === "fact"
      ? { src: "fact", cell: c }
      : { src: "none" }
  }
}

const factKey = (o: Observed): string | null =>
  o.src === "fact" ? o.cell.label : null

/** Where a live check-in stops on its own: its cap, or the first change of fact after it starts. */
export function spanEnd(
  c: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute {
  if (c.until !== undefined) return c.until
  const { checkInCap: cap } = world.policy
  const sleepCap =
    world.facts.shiftOn(dayOf(c.from + 6 * 60)) === null
      ? cap.sleepBeforeOff
      : cap.sleepBeforeWork
  const end = c.from + (c.kind === "sleep" ? sleepCap : cap.other)
  const start = factKey(factAt(c.from))
  for (let m = c.from + STEP; m < end; m += STEP)
    if (factKey(factAt(m)) !== start) return m
  return end
}

const later = (a: CheckIn, b: CheckIn): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt > b.recordedAt : a.seq > b.seq

const latestLive = (
  checkIns: ReadonlyArray<CheckIn>,
  m: Minute
): CheckIn | null => {
  let last: CheckIn | null = null
  for (const c of checkIns) {
    if (c.until !== undefined || c.from > m) continue
    if (
      last === null ||
      c.from > last.from ||
      (c.from === last.from && c.seq > last.seq)
    )
      last = c
  }
  return last
}

/** What happened at `m`, or null for a minute not yet reached. */
export function observed(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Observed | null {
  if (m >= world.now) return null
  const { recorded, checkIns } = world.happened
  for (const r of recorded)
    if (m >= r.from && m < r.from + r.minutes)
      return { src: "practice", recorded: r }
  let recalled: CheckIn | null = null
  for (const c of checkIns)
    if (c.until !== undefined && m >= c.from && m < c.until)
      if (recalled === null || later(c, recalled)) recalled = c
  if (recalled !== null) return { src: "said", checkIn: recalled }
  const live = liveRunning(m, world, factAt)
  if (live !== null) return { src: "said", checkIn: live }
  return factAt(m)
}

/** The live check-in running at `m`, if one is: never a span said afterwards. */
function liveRunning(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): CheckIn | null {
  const { recorded, checkIns } = world.happened
  const last = latestLive(checkIns, m)
  if (last === null) return null
  let cut = spanEnd(last, world, factAt)
  for (const r of recorded) if (r.from > last.from) cut = Math.min(cut, r.from)
  for (const c of checkIns)
    if (c !== last && c.until === undefined && c.from > last.from)
      cut = Math.min(cut, c.from)
  return m < cut ? last : null
}

/**
 * What "Now" shows: a session being recorded, or a live check-in still
 * running, or the fact at this minute. A span said afterwards never becomes
 * "Now", even when it was said to run up to now.
 */
export function liveNow(world: World): Observed {
  const m = world.now - 1
  const factAt = liveFacts(world)
  for (const r of world.happened.recorded)
    if (m >= r.from && m < r.from + r.minutes)
      return { src: "practice", recorded: r }
  const live = liveRunning(m, world, factAt)
  if (live !== null) return { src: "said", checkIn: live }
  return factAt(m)
}
