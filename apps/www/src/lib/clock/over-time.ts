/**
 * Over time (#3708, CLK5): does planning help? Practice sessions each week,
 * done in a planned hour against done at another time, beside the hours
 * planned. Each week sums `heldUp` over its days, so it counts exactly what
 * Today's "How the plan held up" counts. "Before" is the week before Clock's
 * first kept plan, when nothing was planned. Pure.
 */
import type { Known } from "@/lib/clock/fold"
import type { ClockPolicy } from "@/lib/clock/policy"
import { heldUp } from "@/lib/clock/reckon"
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

/**
 * Each week from the one before Clock's first plan to this one, at most
 * `WEEKS_SHOWN` of the newest; none before Clock has kept a plan.
 */
export function weeksOf(
  known: Known,
  first: Day | null,
  now: Minute,
  policy: ClockPolicy
): ReadonlyArray<WeekTally> {
  if (first === null) return []
  const world = {
    facts: known.facts,
    happened: known.happened,
    policy,
    now,
  }
  const today = dayOf(now)
  const earliest = weekStart(first, -1)
  const latest = weekStart(today, 0)
  const from = Math.max(earliest, latest - 7 * (WEEKS_SHOWN - 1))
  const out: Array<WeekTally> = []
  for (let start = from; start <= latest; start += 7) {
    let planned = 0
    let inPlan = 0
    let done = 0
    let skipped = 0
    for (let day = start; day < start + 7 && day <= today; day++) {
      const p = heldUp(known.planOn(day) ?? unplanned(day), world).practice
      planned += p.planned
      inPlan += p.inPlannedHour
      done += p.done
      skipped += p.skipped
    }
    out.push({
      start,
      before: start === earliest,
      planned,
      inPlan,
      other: done - inPlan,
      skipped,
    })
  }
  return out
}
