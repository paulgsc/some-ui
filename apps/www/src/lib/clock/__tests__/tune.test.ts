/**
 * The owner's answers to Clock's proposals (CLK11, #3714): the newest tune of
 * each number holds, only an accepted one moves it, and every plan made from
 * then on is made with it while a plan kept before stays as it was.
 */
import { describe, expect, it } from "vitest"

import type { Stamp } from "@/lib/clock/day"
import { dayView, planToKeep } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { plan } from "@/lib/clock/plan"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { cellsOf, isClockRecord, runsOf } from "@/lib/clock/record"
import { policyOf } from "@/lib/clock/tune"
import type { Day, DayPlan, Tune } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"

import { at, facts } from "./world"

const TUE: Day = 1

const tune = (
  id: string,
  recordedAt: string,
  over: Partial<Tune> = {},
  day = 0
): ClockRecord => ({
  id,
  kind: "tune",
  day,
  recordedAt,
  body: {
    predictor: "sleep",
    param: "sleep.workdayMinutes",
    from: 360,
    to: 420,
    policy: CLOCK_POLICY.version,
    weeks: 3,
    bias: 60,
    decision: "accepted",
    ...over,
  },
})

const T1 = "2026-12-01T08:00:00.000Z"
const T2 = "2026-12-02T08:00:00.000Z"

/** Minutes of `cells` Clock guesses the owner asleep. */
const asleep = (cells: DayPlan): number =>
  cells.filter((c) => c?.k === "guess" && c.kind === "sleep").length * STEP

describe("CLB3: a tune record reads back as one, with exactly its shape", () => {
  it("reads back", () => {
    expect(isClockRecord(JSON.parse(JSON.stringify(tune("a", T1))))).toBe(true)
  })

  it("reads back at any whole number of weeks, so the policy's can move", () => {
    const r = tune("a", T1)
    for (const weeks of [1, 2, 520])
      expect(isClockRecord({ ...r, body: { ...r.body, weeks } })).toBe(true)
  })

  it.each([
    ["no move", { from: 360, to: 360 }],
    ["a number not whole", { to: 420.5 }],
    ["a policy before the first", { policy: 0 }],
    ["no weeks", { weeks: 0 }],
    ["a part of a week", { weeks: 2.5 }],
    ["more than ten years of weeks", { weeks: 521 }],
    ["another answer", { decision: "maybe" }],
    ["an unknown predictor", { predictor: "mood" }],
    ["no path", { param: "" }],
  ])("refuses %s", (_, over) => {
    const r = tune("a", T1)
    expect(isClockRecord({ ...r, body: { ...r.body, ...over } })).toBe(false)
  })
})

describe("CLB3: the newest tune of each number holds, by when it was said, then id", () => {
  it("a later decline is the newest, but the number stays at the last one accepted", () => {
    const k = fold([
      tune("b", T2, { from: 420, to: 480, decision: "declined" }),
      tune("a", T1),
    ])
    expect(k.tunes.newest.get("sleep.workdayMinutes")?.decision).toBe(
      "declined"
    )
    expect(k.tunes.accepted.get("sleep.workdayMinutes")?.to).toBe(420)
    expect(policyOf(k).sleep.workdayMinutes).toBe(420)
  })

  it("two said at the same moment: the later id holds", () => {
    const k = fold([tune("b", T1, { to: 450 }), tune("a", T1, { to: 390 })])
    expect(policyOf(k).sleep.workdayMinutes).toBe(450)
  })

  it("each number by its own path", () => {
    const k = fold([
      tune("a", T1),
      tune("b", T2, {
        predictor: "windDown",
        param: "windDownMinutes",
        from: 60,
        to: 90,
      }),
    ])
    const p = policyOf(k)
    expect([p.sleep.workdayMinutes, p.windDownMinutes]).toEqual([420, 90])
  })
})

describe("CLB3: only an accepted tune moves a guess", () => {
  it("with none, the policy is the base one", () => {
    expect(policyOf(fold([]))).toBe(CLOCK_POLICY)
    expect(policyOf(fold([tune("a", T1, { decision: "declined" })]))).toEqual(
      CLOCK_POLICY
    )
  })

  it("a path this phone doesn't know, or a number past a day, moves nothing", () => {
    expect(
      policyOf(
        fold([
          tune("a", T1, { param: "sleep.napMinutes" }),
          tune("b", T1, { to: DAY + 60 }),
        ])
      )
    ).toEqual(CLOCK_POLICY)
  })
})

describe("CLB3: plans made after an accepted move use it; a kept plan stays", () => {
  const k = fold([tune("a", T1)])
  const known = { ...k, facts: facts() }
  const tuned = policyOf(known)

  it("a work day's guessed night is the accepted length", () => {
    // Before Wednesday: from 00:30 to the 07:30 wake, an hour more than before.
    const before = plan(TUE, facts(), CLOCK_POLICY)
    const after = plan(TUE, facts(), tuned)
    expect(asleep(after) - asleep(before)).toBe(60)
  })

  it("a day ahead shows the plan made with it, a kept day the plan as kept", () => {
    const now = at(TUE, 12)
    const kept = freeze(TUE, facts(), CLOCK_POLICY, at(TUE, 6))
    const keptRecord: ClockRecord = {
      id: "p",
      kind: "plan",
      day: TUE,
      recordedAt: T1,
      body: {
        v: 1,
        madeAt: kept.madeAt,
        policy: CLOCK_POLICY.version,
        cells: runsOf(kept.cells),
      },
    }
    const withPlan = {
      ...fold([tune("a", T1), keptRecord]),
      facts: facts(),
    }
    const p = policyOf(withPlan)
    expect(dayView(TUE, withPlan, now, p).shown).toEqual(kept.cells)
    expect(dayView(TUE + 1, withPlan, now, p).shown).toEqual(
      plan(TUE + 1, facts(), tuned)
    )
  })

  it("today's plan, kept the first time Clock opens the day, is made with it", () => {
    // No shift kept, so every day is off: the before-a-day-off night moves.
    const stamp: Stamp = { id: "k", at: T2, now: at(TUE, 6) }
    const records = [
      tune("a", T1, { param: "sleep.offMinutes", from: 420, to: 480 }),
    ]
    const p = policyOf(fold(records))
    const record = planToKeep(records, p, stamp)
    const cells = record?.kind === "plan" ? cellsOf(record.body.cells) : null
    const { facts: none } = fold(records)
    expect(cells).toEqual(freeze(TUE, none, p, at(TUE, 6)).cells)
    expect(asleep(cells ?? [])).toBe(
      asleep(freeze(TUE, none, CLOCK_POLICY, at(TUE, 6)).cells) + 60
    )
  })

  it("the reminder's day reads the night with it", () => {
    const now = at(TUE, 12)
    const nights = (p: typeof tuned): ReadonlyArray<number> =>
      clockDay(known, now, p).asleep.map(
        (s) => (s.until.getTime() - s.from.getTime()) / 60_000
      )
    expect(nights(tuned)).not.toEqual(nights(CLOCK_POLICY))
  })
})
