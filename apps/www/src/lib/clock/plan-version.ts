/** The day's kept plan and its re-plans (C1750). */
import { plan } from "@/lib/clock/plan"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { Day, Facts, Minute, PlanVersion } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"

/**
 * The first version of a day's plan, as made at `madeAt`: practice only in
 * whole hours from then on, since an hour already gone can't be planned
 * (C1755).
 */
export function freeze(
  day: Day,
  facts: Facts,
  policy: ClockPolicy,
  madeAt: Minute
): PlanVersion {
  const fromHour = Math.max(0, Math.ceil((madeAt - day * DAY) / 60))
  return {
    day,
    v: 1,
    madeAt,
    cells: plan(day, facts, policy, { fromHour, used: 0 }),
  }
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
  const cut = stepFrom(kept.day, now)
  const perHour = 60 / STEP
  const hourOf = (i: number): number => Math.floor(i / perHour)
  // The dose holds across versions: hours planned before now, an hour under
  // way included, count against it and stay as planned.
  const retained = new Set<number>()
  kept.cells.forEach((c, i) => {
    if (i < cut && c?.k === "planned") retained.add(hourOf(i))
  })
  const fresh = plan(kept.day, facts, policy, {
    fromHour: Math.ceil((cut * STEP) / 60),
    used: retained.size,
  })
  return {
    day: kept.day,
    v: kept.v + 1,
    madeAt: now,
    cells: kept.cells.map((c, i) =>
      i < cut || retained.has(hourOf(i)) ? c : (fresh[i] ?? null)
    ),
  }
}
