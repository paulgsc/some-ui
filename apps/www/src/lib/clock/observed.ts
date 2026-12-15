/**
 * What happened at a minute (#3703, CLK1), from what was recorded and said.
 * In order, the first that holds:
 *
 * 1. a session a practice app recorded, covering the minute;
 * 2. a span said afterwards (`until` set) covering it, the latest said winning
 *    (by `recordedAt`, then `seq`);
 * 3. a live check-in still running: started at or before the minute, and not
 *    yet ended by a later live check-in, a recorded session starting at or
 *    after it, or its cap; a fact it runs into never ends it;
 * 4. a fact (a shift, the drive, a game, an event), which needs no check-in
 *    (C1769);
 * 5. nothing: not said.
 *
 * Pure. `World` carries the time "now"; nothing reads a clock. A live
 * report's end is worked out once per world and kept with it (`liveEnds`),
 * as a world is never changed in place.
 */
import { assertNever } from "@some-ui/core-utils"

import { placeOf } from "@/lib/clock/modes"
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
  Shift,
} from "@/lib/clock/types"
import { covers, DAY, dayOf, STEP } from "@/lib/clock/types"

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

/**
 * The run of the fact at `m`: where that same fact (its kind, name and
 * source, unbroken on the plan's grid) began, back to a day, and where it
 * ends. Two facts of one name with a gap between them are two runs. Null
 * when no fact is at `m`.
 */
export function factRun(
  m: Minute,
  factAt: (m: Minute) => Observed
): { readonly from: Minute; readonly until: Minute } | null {
  const at = factAt(m)
  if (at.src !== "fact") return null
  const { cell } = at
  const same = (n: Minute): boolean => {
    const o = factAt(n)
    return (
      o.src === "fact" &&
      o.cell.kind === cell.kind &&
      o.cell.label === cell.label &&
      o.cell.source === cell.source
    )
  }
  const grid = Math.floor(m / STEP) * STEP
  let from = grid
  while (from > m - DAY && same(from - STEP)) from -= STEP
  let until = grid + STEP
  while (until < m + DAY && same(until)) until += STEP
  return { from, until }
}

/** Where a live check-in's cap ends it: sleep before a work day or a day off, or anything else. */
export function capEnd(c: CheckIn, world: World): Minute {
  const { checkInCap: cap } = world.policy
  if (c.kind !== "sleep") return c.from + cap.other
  const sleepCap =
    world.facts.shiftOn(dayOf(c.from + 6 * 60)) === null
      ? cap.sleepBeforeOff
      : cap.sleepBeforeWork
  return c.from + sleepCap
}

/**
 * Whether work `c` is at the shift's job: said on a sheet, or dialled under
 * the work place.
 */
const atJob = (c: CheckIn): boolean =>
  c.mode === undefined || placeOf(c.mode) === "work"

/**
 * The end of the fact of `c`'s own kind it was said in (C2210), which
 * vouches for it to there: work at the job said in a shift or on the drive
 * to it, the drive said on the drive, an appointment at an event (the plan
 * draws an errand as one too), leisure during a game.
 * Read from the facts themselves, so another fact inside the one it was said
 * in, or a different one right after it, never stands in for it. Null when
 * it was said in none.
 */
export function vouchedUntil(c: CheckIn, world: World): Minute | null {
  const { facts, policy } = world
  const at = c.from
  const shifts = (): ReadonlyArray<Shift> => {
    const day = dayOf(at)
    return [day - 1, day, day + 1].flatMap((d) => {
      const s = facts.shiftOn(d)
      return s === null ? [] : [s]
    })
  }
  const drive = policy.driveMinutes
  switch (c.kind) {
    case "work": {
      if (!atJob(c)) return null
      return (
        shifts().find((s) => s.from - drive <= at && at < s.until)?.until ??
        null
      )
    }
    case "drive": {
      for (const s of shifts()) {
        if (s.from - drive <= at && at < s.from) return s.from
        if (s.until <= at && at < s.until + drive) return s.until + drive
      }
      return null
    }
    case "appointment": {
      return (
        facts.events.find((e) => e.from <= at && at < e.until)?.until ?? null
      )
    }
    case "leisure": {
      const game = facts.games.find(
        (g) => g.kickoff <= at && at < g.kickoff + g.minutes
      )
      return game === undefined ? null : game.kickoff + game.minutes
    }
    // No fact is of these kinds: nothing vouches for them.
    case "sleep":
    case "rest":
    case "practice":
    case "other":
    case "unknown": {
      return null
    }
    default: {
      return assertNever(c.kind)
    }
  }
}

/**
 * Whether the fact `cell` at `m` agrees with what `c` says: it is of its
 * kind, or it is the drive to the shift, which vouches for work said on it
 * (C2210); work not at the job agrees with neither (C2396). Any other fact,
 * even one inside the shift, is another fact.
 */
export function agrees(
  c: CheckIn,
  m: Minute,
  cell: Extract<Observed, { src: "fact" }>["cell"],
  world: World
): boolean {
  if (c.kind === "work" && !atJob(c)) return false
  if (cell.kind === c.kind) return true
  return (
    c.kind === "work" &&
    cell.kind === "drive" &&
    vouchedUntil({ ...c, from: m }, world) !== null
  )
}

/**
 * Where `c` first ran into a fact of another kind that began after it was
 * said (the drive running into the shift), up to `until`; null when it ran
 * into none. A fact is its run on the plan's grid (`factRun`), so the one
 * under way when it was said, the owner's to see, never counts, while a
 * later one of the same name does; nor does one that agrees with it
 * (`agrees`) (#3900).
 */
export function disagreedAt(
  c: CheckIn,
  until: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): Minute | null {
  for (let m = (Math.floor(c.from / STEP) + 1) * STEP; m <= until; m += STEP) {
    const o = factAt(m)
    if (o.src !== "fact" || agrees(c, m, o.cell, world)) continue
    const run = factRun(m, factAt)
    if (run !== null && run.from > c.from) return run.from
  }
  return null
}

/**
 * Where a live check-in stops on its own: its cap, or, when a fact of its
 * own kind it was said in runs longer, that fact's end (C2210). A fact it
 * runs into never ends it, as a check-in during a fact overrides it (C1769)
 * and a task kept runs until the next one kept (C2132).
 */
export function spanEnd(c: CheckIn, world: World): Minute {
  if (c.until !== undefined) return c.until
  const cap = capEnd(c, world)
  const vouched = vouchedUntil(c, world)
  return vouched === null ? cap : Math.max(cap, vouched)
}

/** When something was said: the minute, and the order within it. */
export type Said = { readonly recordedAt: Minute; readonly seq: number }

/** Whether `a` was said before `b`: by minute, then by order within it. */
export const saidBefore = (a: Said, b: Said): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt < b.recordedAt : a.seq < b.seq

const later = (a: CheckIn, b: CheckIn): boolean => saidBefore(b, a)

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

/**
 * Where `o` ends `c`, if it does. An open report ends every report said going
 * before its start, at its start. An ended correction of a live saying ends
 * exactly what that saying's last live start was ending (said before it, by
 * start and then order): at its own start when that is after `c`'s, else
 * where that start was, so a correction never revives what a live start
 * ended (CLE1).
 */
function endOf(o: CheckIn, c: CheckIn): Minute | null {
  if (o.until === undefined) return o.from > c.from ? o.from : null
  const first = o.startedLive
  if (first === undefined) return null
  const before =
    c.from < first.from || (c.from === first.from && c.seq < first.seq)
  if (!before) return null
  return o.from > c.from ? o.from : first.from
}

/** Where the next live start after `c` ends it, regardless of when it was entered. */
function nextLiveStart(c: CheckIn, world: World): Minute | null {
  let next: Minute | null = null
  for (const o of world.happened.checkIns) {
    const end = endOf(o, c)
    if (end !== null) next = next === null ? end : Math.min(next, end)
  }
  return next
}

/** Where a live check-in ends without a recorded session: its own end, or the next live start (a correction of one included, CLE1). */
export function saidUntil(c: CheckIn, world: World): Minute {
  const end = spanEnd(c, world)
  const next = nextLiveStart(c, world)
  return next === null ? end : Math.min(end, next)
}

/**
 * Where a check-in ends as the timeline reads it: its own end when said
 * afterwards; live, where `saidUntil` ends it or a session recorded at or
 * after its start cuts it.
 */
export function checkInEnd(c: CheckIn, world: World): Minute {
  if (c.until !== undefined) return c.until
  const known = liveEnds.get(world) ?? new Map<CheckIn, Minute>()
  const cached = known.get(c)
  if (cached !== undefined) return cached
  let cut = saidUntil(c, world)
  for (const r of world.happened.recorded)
    if (r.from >= c.from) cut = Math.min(cut, r.from)
  liveEnds.set(world, known.set(c, cut))
  return cut
}

/** Each world's live ends, worked out once: a world is never changed in place. */
const liveEnds = new WeakMap<World, Map<CheckIn, Minute>>()

/** The live check-in running at `m`, if one is: never a span said afterwards. */
function liveRunning(m: Minute, world: World): CheckIn | null {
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
  return m < checkInEnd(last, world) ? last : null
}

/** Steps 1, 3 and 4: what happened at `m` without spans said afterwards. */
function recordedOrLive(
  m: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): Observed {
  const r = sessionAt(world, m)
  if (r !== undefined) return { src: "practice", recorded: r }
  const live = liveRunning(m, world)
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
 * Whether `c` is what happened anywhere from its start to `until`: a saying
 * a later one took over in full (the dial's "takes the overlap") is no
 * longer what happened there. Read at its first minute, then on the plan's
 * grid, so a window off the grid or shorter than a step is still read.
 */
export function holdsIn(
  c: CheckIn,
  until: Minute,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): boolean {
  const minutes = [c.from]
  for (let m = (Math.floor(c.from / STEP) + 1) * STEP; m < until; m += STEP)
    minutes.push(m)
  return minutes.some((m) => {
    const o = observed(m, world, factAt)
    return o?.src === "said" && o.checkIn === c
  })
}

/**
 * What "Now" shows: a session being recorded, a live check-in still running,
 * or the fact at this minute. A span said afterwards never becomes "Now",
 * even when it was said to run up to now.
 */
export const liveNow = (world: World): Observed =>
  recordedOrLive(world.now, world, liveFacts(world))
