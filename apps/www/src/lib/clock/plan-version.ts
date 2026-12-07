/**
 * The day's plan as a hypothesis (C1770): made once, kept, and replaced only
 * by a new version from a moment on. What happened never changes what was
 * planned; only a re-plan does, and it keeps the earlier version.
 */
import { plan } from "@/lib/clock/plan"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { Day, Facts, Minute, PlanVersion } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"

/** The first version of a day's plan, as made at `madeAt`. */
export function freeze(
  day: Day,
  facts: Facts,
  policy: ClockPolicy,
  madeAt: Minute
): PlanVersion {
  return { day, v: 1, madeAt, cells: plan(day, facts, policy) }
}

/** The first step of the day at or after `at`. */
const stepFrom = (day: Day, at: Minute): number =>
  Math.max(0, Math.ceil((at - day * DAY) / STEP))

const factLabel = (c: PlanVersion["cells"][number]): string | null =>
  c !== null && c.k === "fact" ? c.label : null

/** Whether the facts for the rest of the day differ from those the kept version was made with. */
export function factsChangedSince(
  kept: PlanVersion,
  facts: Facts,
  policy: ClockPolicy,
  now: Minute
): boolean {
  const live = plan(kept.day, facts, policy)
  for (let i = stepFrom(kept.day, now); i < live.length; i++)
    if (factLabel(kept.cells[i] ?? null) !== factLabel(live[i] ?? null))
      return true
  return false
}

/** A new version: the kept plan up to `now`, the plan made from today's facts after it. */
export function replan(
  kept: PlanVersion,
  facts: Facts,
  policy: ClockPolicy,
  now: Minute
): PlanVersion {
  const live = plan(kept.day, facts, policy)
  const cut = stepFrom(kept.day, now)
  return {
    day: kept.day,
    v: kept.v + 1,
    madeAt: now,
    cells: kept.cells.map((c, i) => (i < cut ? c : (live[i] ?? null))),
  }
}
