/**
 * Over time (#3708, CLK5): does planning help? Practice sessions each week,
 * done in a planned hour against done at another time, beside the hours
 * planned. Each week sums `practiceOn` over its days, the count Today's "How
 * the plan held up" gives (`heldUp`). "Before" is the week before Clock's
 * first kept plan, when nothing was planned. Pure.
 */
import type { Known } from "@/lib/clock/fold"
import { liveFacts } from "@/lib/clock/observed"
import type { ClockPolicy } from "@/lib/clock/policy"
import { practiceOn } from "@/lib/clock/reckon"
import type { ClockRecord } from "@/lib/clock/record"
import type { Day, Minute, PlanVersion } from "@/lib/clock/types"
import { DAY, dayOf, STEPS } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"

/** How many weeks Over time shows, the newest last. */
export const WEEKS_SHOWN = 8

export type WeekTally = {
  /** The week's Monday. */
  readonly start: Day
  /** The week before Clock's first plan. */
  readonly before: boolean
  readonly planned: number
  /** Sessions started in a planned hour. */
  readonly inPlan: number
  /** Sessions started at any other time. */
  readonly other: number
  readonly skipped: number
}

/** The first day Clock kept a plan for, or null before it has kept one. */
export function firstPlanDay(records: ReadonlyArray<ClockRecord>): Day | null {
  let first: Day | null = null
  for (const r of records)
    if (r.kind === "plan" && (first === null || r.day < first)) first = r.day
  return first
}

/** A day with no plan: nothing planned, so every session counts as another time. */
const unplanned = (day: Day): PlanVersion => ({
  day,
  v: 0,
  madeAt: day * DAY,
  cells: Array.from({ length: STEPS }, () => null),
})

/** The Mondays of the weeks shown: from the one before Clock's first plan to this one, at most `WEEKS_SHOWN`. */
export function weekStarts(first: Day | null, today: Day): ReadonlyArray<Day> {
  if (first === null) return []
  const earliest = weekStart(first, -1)
  const latest = weekStart(today, 0)
  const from = Math.max(earliest, latest - 7 * (WEEKS_SHOWN - 1))
  const out: Array<Day> = []
  for (let start = from; start <= latest; start += 7) out.push(start)
  return out
}

/**
 * One week's practice up to `now`. For a week before this one, a later `now`
 * gives the same count while the records are the same, so Over time works
 * out past weeks only when the records or the week change.
 */
export function weekTally(
  start: Day,
  known: Known,
  first: Day,
  now: Minute,
  policy: ClockPolicy
): WeekTally {
  const world = { facts: known.facts, happened: known.happened, policy, now }
  const factAt = liveFacts(world)
  const today = dayOf(now)
  let planned = 0
  let inPlan = 0
  let done = 0
  let skipped = 0
  for (let day = start; day < start + 7 && day <= today; day++) {
    const p = practiceOn(known.planOn(day) ?? unplanned(day), world, factAt)
    planned += p.planned
    inPlan += p.inPlannedHour
    done += p.done
    skipped += p.skipped
  }
  return {
    start,
    before: start === weekStart(first, -1),
    planned,
    inPlan,
    other: done - inPlan,
    skipped,
  }
}

/** Each week shown (`weekStarts`), as Clock knows it at `now`; none before Clock has kept a plan. */
export function weeksOf(
  known: Known,
  first: Day | null,
  now: Minute,
  policy: ClockPolicy
): ReadonlyArray<WeekTally> {
  if (first === null) return []
  return weekStarts(first, dayOf(now)).map((start) =>
    weekTally(start, known, first, now, policy)
  )
}
