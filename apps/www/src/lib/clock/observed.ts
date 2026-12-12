/**
 * What happened at a minute (#3703, CLK1), from what was recorded and said.
 * In order, the first that holds:
 *
 * 1. a session a practice app recorded, covering the minute;
 * 2. a span said afterwards (`until` set) covering it, the latest said winning
 *    (by `recordedAt`, then `seq`);
 * 3. a live check-in still running: started at or before the minute, and not
 *    yet ended by a later live check-in, a recorded session starting at or
 *    after it, a fact boundary or its cap;
 * 4. a fact (a shift, the drive, a game, an event), which needs no check-in
 *    (C1769);
 * 5. nothing: not said.
 *
 * Pure. `World` carries the time "now"; nothing reads a clock.
 */
import { cellOf, plan } from "@/lib/clock/plan"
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
import { covers, dayOf, STEP } from "@/lib/clock/types"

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
    const c = cellOf(of(dayOf(m)), m)
    return c?.k === "fact" ? { src: "fact", cell: c } : { src: "none" }
  }
}

const factKey = (o: Observed): string | null =>
  o.src === "fact" ? o.cell.label : null

/** Where a live check-in's cap ends it: sleep before a work day or a day off, or anything else. */
export function capEnd(c: CheckIn, world: World): Minute {
  const { checkInCap: cap } = world.policy
  const sleepCap =
    world.facts.shiftOn(dayOf(c.from + 6 * 60)) === null
      ? cap.sleepBeforeOff
      : cap.sleepBeforeWork
  return c.from + (c.kind === "sleep" ? sleepCap : cap.other)
}

/** Where a live check-in stops on its own: its cap, or the first change of fact after it starts. */
export function spanEnd(
  c: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute {
  if (c.until !== undefined) return c.until
  const end = capEnd(c, world)
  const start = factKey(factAt(c.from))
  // Facts change on the plan's grid: scan its boundaries, not the check-in's minute offset.
  for (let m = (Math.floor(c.from / STEP) + 1) * STEP; m < end; m += STEP)
    if (factKey(factAt(m)) !== start) return m
  return end
}

const later = (a: CheckIn, b: CheckIn): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt > b.recordedAt : a.seq > b.seq

// The recorded session at `m`. Before now, any that covers it: a sitting
// covers the minute it was last left. At now, only one reported while still
// under way, which runs through now as its end is not yet known: one already
// left, as every sitting home recorded is, is no longer Now, though it covers
// this minute, and a live check-in or a fact shows instead.
const sessionAt = (world: World, m: Minute): Recorded | undefined =>
  world.happened.recorded.find((r) => {
    const until = r.from + r.minutes
    if (m !== world.now) return covers({ from: r.from, until }, m)
    return (
      r.running === true && r.reached !== "finished" && r.from < m && m <= until
    )
  })

/** Where a live check-in ends without a recorded session: its own end, or the next live check-in. */
export function saidUntil(
  c: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute {
  let end = spanEnd(c, world, factAt)
  for (const o of world.happened.checkIns)
    if (o !== c && o.until === undefined && o.from > c.from)
      end = Math.min(end, o.from)
  return end
}

/**
 * Where a check-in ends as the timeline reads it: its own end when said
 * afterwards; live, where `saidUntil` ends it or a session recorded at or
 * after its start cuts it.
 */
export function checkInEnd(
  c: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute {
  if (c.until !== undefined) return c.until
  let cut = saidUntil(c, world, factAt)
  for (const r of world.happened.recorded)
    if (r.from >= c.from) cut = Math.min(cut, r.from)
  return cut
}

/** The live check-in running at `m`, if one is: never a span said afterwards. */
function liveRunning(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): CheckIn | null {
  const { checkIns } = world.happened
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
  if (last === null) return null
  return m < checkInEnd(last, world, factAt) ? last : null
}

/** Steps 1, 3 and 4: what happened at `m` without spans said afterwards. */
function recordedOrLive(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): Observed {
  const r = sessionAt(world, m)
  if (r !== undefined) return { src: "practice", recorded: r }
  const live = liveRunning(m, world, factAt)
  if (live !== null) return { src: "said", checkIn: live }
  return factAt(m)
}

/** What happened at `m`, or null for a minute not yet reached. */
export function observed(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Observed | null {
  if (m >= world.now) return null
  if (sessionAt(world, m) === undefined) {
    let recalled: CheckIn | null = null
    for (const c of world.happened.checkIns)
      if (c.until !== undefined && covers({ from: c.from, until: c.until }, m))
        if (recalled === null || later(c, recalled)) recalled = c
    if (recalled !== null) return { src: "said", checkIn: recalled }
  }
  return recordedOrLive(m, world, factAt)
}

/**
 * What "Now" shows: a session being recorded, a live check-in still running,
 * or the fact at this minute. A span said afterwards never becomes "Now",
 * even when it was said to run up to now.
 */
export const liveNow = (world: World): Observed =>
  recordedOrLive(world.now, world, liveFacts(world))
