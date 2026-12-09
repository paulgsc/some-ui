import { describe, expect, it } from "vitest"

import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import {
  firstPlanDay,
  WEEKS_SHOWN,
  weeksOf,
  weekTally,
} from "@/lib/clock/over-time"
import { cellOf } from "@/lib/clock/plan"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { heldUp } from "@/lib/clock/reckon"
import type { ClockRecord } from "@/lib/clock/record"
import { runsOf } from "@/lib/clock/record"
import type { CheckIn, Day, Minute } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

import { at, facts, said } from "./world"

const plan = (day: Day): ClockRecord => {
  const v = freeze(day, facts(), CLOCK_POLICY, at(day, 6))
  return {
    id: `p${String(day)}`,
    kind: "plan",
    day,
    recordedAt: "2026-12-07T06:00:00.000Z",
    body: { v: 1, madeAt: v.madeAt, policy: 1, cells: runsOf(v.cells) },
  }
}

/** What Clock knows with plans kept on `days` and practice said in `checkIns`. */
function known(
  days: ReadonlyArray<Day>,
  checkIns: ReadonlyArray<CheckIn>
): {
  readonly known: Known
  readonly records: ReadonlyArray<ClockRecord>
} {
  const records = days.map(plan)
  const k = fold(records)
  return {
    records,
    known: {
      ...k,
      facts: facts(),
      happened: { ...k.happened, checkIns },
    },
  }
}

/** The first planned hour of `day`, as its plan was kept. */
const plannedHour = (day: Day): Minute => {
  const cells = freeze(day, facts(), CLOCK_POLICY, at(day, 6)).cells
  for (let m = day * DAY; m < (day + 1) * DAY; m += 60)
    if (cellOf(cells, m)?.k === "planned") return m
  throw new Error("nothing planned")
}

const practice = (from: Minute): CheckIn =>
  said({ from, until: from + 30, kind: "practice", practice: "topik" })

describe("CLV1: Over time counts each week's sessions in a planned hour and at other times, from the week before Clock", () => {
  it("shows nothing before Clock has kept a plan", () => {
    const { known: k } = known([], [])
    expect(weeksOf(k, firstPlanDay([]), at(10, 12), CLOCK_POLICY)).toEqual([])
  })

  it("starts the week before the first plan, and counts what heldUp counts", () => {
    const MON2 = 7
    const inPlan = practice(plannedHour(MON2))
    const other = practice(at(MON2 + 1, 7))
    const before = practice(at(2, 7))
    const { known: k, records } = known(
      [MON2, MON2 + 1, MON2 + 2],
      [inPlan, other, before]
    )
    const weeks = weeksOf(
      k,
      firstPlanDay(records),
      at(MON2 + 2, 23),
      CLOCK_POLICY
    )
    expect(weeks.map((w) => [w.start, w.before])).toEqual([
      [0, true],
      [7, false],
    ])
    expect(weeks[0]).toMatchObject({ planned: 0, inPlan: 0, other: 1 })
    expect(weeks[1]).toMatchObject({ inPlan: 1, other: 1 })
    expect(weeks[1]?.planned).toBeGreaterThan(0)
  })

  it("gives each week exactly the practice heldUp gives its days, skips included", () => {
    const MON2 = 7
    const hour = plannedHour(MON2 + 1)
    const { known: base, records } = known(
      [MON2, MON2 + 1],
      // A session in a later week too, which this week doesn't count.
      [
        practice(plannedHour(MON2)),
        practice(at(MON2 + 1, 6)),
        practice(at(MON2 + 8, 6)),
      ]
    )
    const k: Known = {
      ...base,
      happened: {
        ...base.happened,
        skips: [{ hour, practice: "topik", why: "No time" }],
      },
    }
    const now = at(MON2 + 1, 23)
    const world = {
      facts: k.facts,
      happened: k.happened,
      policy: CLOCK_POLICY,
      now,
    }
    const sum = { planned: 0, done: 0, inPlannedHour: 0, skipped: 0 }
    for (const day of [MON2, MON2 + 1]) {
      const kept = k.planOn(day)
      if (kept === null) throw new Error("no plan kept")
      const p = heldUp(kept, world).practice
      sum.planned += p.planned
      sum.done += p.done
      sum.inPlannedHour += p.inPlannedHour
      sum.skipped += p.skipped
    }
    const week = weeksOf(k, firstPlanDay(records), now, CLOCK_POLICY).at(-1)
    expect(week).toMatchObject({
      planned: sum.planned,
      inPlan: sum.inPlannedHour,
      other: sum.done - sum.inPlannedHour,
      skipped: 1,
    })
    expect(sum.skipped).toBe(1)
  })

  it("a session across Sunday midnight, partly said over, counts the same at any later now", () => {
    const SUN = 13
    const across = said({
      from: at(SUN, 23, 50),
      until: at(SUN + 1, 0, 20),
      kind: "practice",
      practice: "topik",
      recordedAt: at(SUN + 1, 0, 25),
    })
    const over = said({
      from: at(SUN, 23, 50),
      until: at(SUN + 1, 0, 0),
      kind: "rest",
      recordedAt: at(SUN + 1, 0, 30),
    })
    const { known: k, records } = known([7], [across, over])
    const first = firstPlanDay(records)
    if (first === null) throw new Error("no plan")
    const soon = weekTally(7, k, first, at(SUN + 1, 0, 40), CLOCK_POLICY)
    expect(soon.inPlan + soon.other).toBe(1)
    expect(weekTally(7, k, first, at(SUN + 3, 12), CLOCK_POLICY)).toEqual(soon)
  })

  it("a past week comes out the same for any later now", () => {
    const { known: k, records } = known([7, 8], [practice(at(8, 6))])
    const first = firstPlanDay(records)
    if (first === null) throw new Error("no plan")
    expect(weekTally(7, k, first, at(14, 0), CLOCK_POLICY)).toEqual(
      weekTally(7, k, first, at(20, 13), CLOCK_POLICY)
    )
  })

  it("shows at most the newest weeks", () => {
    const { known: k, records } = known([0], [])
    const weeks = weeksOf(
      k,
      firstPlanDay(records),
      at(7 * 20, 12),
      CLOCK_POLICY
    )
    expect(weeks).toHaveLength(WEEKS_SHOWN)
    expect(weeks.at(-1)?.start).toBe(7 * 20)
    expect(weeks.some((w) => w.before)).toBe(false)
  })
})
