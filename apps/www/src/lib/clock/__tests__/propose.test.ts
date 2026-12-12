/**
 * Clock's proposals (CLK11, #3714): a bias held the same way, at least the
 * policy's least, for its weeks in a row up to the last whole week proposes a
 * move in whole steps; a decline keeps the same one from being asked again
 * until the bias changes (`propose.ts`).
 */
import { describe, expect, it } from "vitest"

import type { WeekBias } from "@/lib/clock/bias"
import type { Stamp } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { TuneProposal } from "@/lib/clock/propose"
import { learned, proposalOf, runOf, tuneRecord } from "@/lib/clock/propose"
import type { Tune } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

import { at, facts, said } from "./world"

const P = CLOCK_POLICY
const LEAST = P.tune.leastMinutes

/** Whole weeks from Monday 0 with these biases. */
const weeks = (...biases: ReadonlyArray<number | null>): Array<WeekBias> =>
  biases.map((bias, i) => ({ start: i * 7, bias, live: 3, recalled: 0 }))

const NONE = fold([])

let n = 0
const stamp = (day: number): Stamp => ({
  id: `t${String(++n)}`,
  at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
  now: day * DAY + 12 * 60,
})

/** What Clock knows after the owner answered `proposal` on `day`. */
const answered = (
  proposal: TuneProposal,
  decision: Tune["decision"],
  day: number
): Pick<Known, "tunes"> => fold([tuneRecord(proposal, decision, stamp(day))])

const propose = (
  biases: ReadonlyArray<number | null>,
  known: Pick<Known, "tunes"> = NONE
): TuneProposal | null =>
  proposalOf("sleep.workdayMinutes", weeks(...biases), known, P)

describe("CLB2: a proposal stands on a run of whole weeks off the same way, at least the least", () => {
  it("three weeks at the least propose; two don't", () => {
    expect(propose([LEAST, LEAST, LEAST])).toEqual({
      of: "tune",
      predictor: "sleep",
      param: "sleep.workdayMinutes",
      from: 360,
      to: 390,
      weeks: 3,
      bias: 30,
    })
    expect(propose([null, LEAST, LEAST])).toBeNull()
  })

  it("a week a minute short of the least breaks the run", () => {
    expect(propose([LEAST - 1, LEAST, LEAST])).toBeNull()
    expect(propose([LEAST, LEAST - 1, LEAST, LEAST])).toBeNull()
  })

  it("a week the other way, or one too little was said in, breaks it", () => {
    expect(propose([60, -60, 60, 60])).toBeNull()
    expect(propose([60, null, 60, 60])).toBeNull()
  })

  it("the last whole week must be off: a run that ended proposes nothing", () => {
    expect(propose([60, 60, 60, 0])).toBeNull()
  })

  it("moves by the run's median week, in whole steps, either way", () => {
    expect(propose([55, 62, 70, 61])).toMatchObject({
      to: 420,
      weeks: 4,
      bias: 61,
    })
    expect(propose([-40, -50, -45])).toMatchObject({ to: 315, bias: -45 })
  })

  it("one far-off week moves nothing: the median, and with an even count the middle week nearer zero", () => {
    expect(propose([30, 30, 240])).toMatchObject({ to: 390, bias: 30 })
    expect(propose([-30, -240, -30])).toMatchObject({ to: 330, bias: -30 })
    expect(propose([30, 30, 240, 240])).toMatchObject({ to: 390, bias: 30 })
  })

  it("runOf is the weeks back to the first that breaks the run", () => {
    expect(runOf(weeks(60, 60, 60), LEAST)).toHaveLength(3)
    expect(runOf(weeks(0, 60, 60, 60), LEAST)?.[0]?.start).toBe(7)
  })
})

describe("CLB2: not now holds back only the run of weeks it was said over", () => {
  // Weeks 7–21 ran an hour over; the owner said no on day 29, the week after.
  const asked = propose([0, 60, 60, 60])
  if (asked === null) throw new Error("fixture")
  const no = answered(asked, "declined", 29)

  it("not over the same run of weeks, at any move", () => {
    expect(propose([0, 60, 60, 60, 60, 60], no)).toBeNull()
    expect(propose([0, 60, 60, 90, 90, 90], no)).toBeNull()
  })

  it("a run reaching back past the weeks read, from before the no, is the same run: not asked", () => {
    expect(propose([90, 90, 90, 90, 90, 90], no)).toBeNull()
  })

  it("a new run, after a week that broke the streak, is asked, even at the same move", () => {
    expect(propose([0, 60, 60, 60, 60, 0, 60, 60, 60], no)).toMatchObject({
      to: asked.to,
      weeks: 3,
    })
    expect(propose([0, 60, 60, 60, 60, 0, 90, 90, 90], no)).toMatchObject({
      to: 450,
      weeks: 3,
    })
  })

  it("a run whose first week is the no's own week is a new one: asked", () => {
    // Said no on day 29, in the week of day 28; the other way from that week on.
    expect(propose([0, 60, 60, 60, -60, -60, -60], no)).toMatchObject({
      to: 300,
      weeks: 3,
    })
  })

  it("a run whose first week is the last whole week before the no is still the run declined", () => {
    // Weeks 7 and 14 fell under the least (a night recalled later, say); from day 21 it is the same run.
    expect(propose([0, 0, 0, 60, 60, 60, 60], no)).toBeNull()
  })

  it("a run that started after the no is asked once it fills every week read", () => {
    // Said no in the week before the first week read; the run since fills all twelve.
    const before = answered(asked, "declined", -3)
    expect(
      propose(
        Array.from({ length: 12 }, () => 60),
        before
      )
    ).toMatchObject({ to: asked.to, weeks: 12 })
  })

  it("an accepted one gates nothing: the weeks are read against the moved number", () => {
    const yes = answered(asked, "accepted", 29)
    expect(propose([0, 60, 60, 60, 60, 60], yes)).not.toBeNull()
  })
})

describe("CLB2: what Clock has learned, from what was said, week by week", () => {
  // Five weeks of nights recalled each morning: 23:30 to the guessed wake, an hour over.
  const MON = 35
  const nights = Array.from({ length: MON }, (_, day) => day)
    .filter((day) => day % 7 < 5)
    .map((day) =>
      said({
        from: at(day, -0.5),
        until: at(day, 7, 30),
        kind: "sleep",
        recordedAt: at(day, 7, 30),
      })
    )
  const k = fold([])
  const known: Known = {
    ...k,
    facts: facts(),
    happened: { ...k.happened, checkIns: nights },
  }

  it("says how far off the work-day sleep ran lately, and proposes the move", () => {
    const sleep = learned(known, P, MON).find(
      (l) => l.param === "sleep.workdayMinutes"
    )
    expect(sleep?.lately).toBe(120)
    expect(sleep?.proposal).toMatchObject({ from: 360, to: 480, weeks: 5 })
  })

  it("reads nothing it wasn't told: the other numbers have no lately and no proposal", () => {
    for (const l of learned(known, P, MON))
      if (l.param !== "sleep.workdayMinutes")
        expect([l.lately, l.proposal]).toEqual([null, null])
  })
})
