import { describe, expect, it } from "vitest"

import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { instantOf, minuteOf } from "@/lib/clock/time"
import { DAY, STEP } from "@/lib/clock/types"

import { at, facts, said } from "./world"

describe("CLN2: the reminder reads Clock's day as Clock shows it", () => {
  const MON = 0
  const now = at(MON, 12)
  const known: Known = { ...fold([]), facts: facts(), planOn: () => null }
  const day = clockDay(known, now, CLOCK_POLICY)

  it("each planned hour ahead starts where Clock's plan does, on the wall clock", () => {
    const cells = freeze(MON, facts(), CLOCK_POLICY, now).cells
    const firstPlanned = cells.findIndex((c) => c?.k === "planned")
    const first = day.planned.at(0)
    expect(first).toBeDefined()
    expect(first && minuteOf(first.at)).toBe(MON * DAY + firstPlanned * STEP)
  })

  it("a guessed sleep is an asleep span, and none starts at a planned hour", () => {
    expect(day.asleep.length).toBeGreaterThan(0)
    for (const s of day.asleep) expect(s.until > s.from).toBe(true)
    for (const p of day.planned)
      expect(day.asleep.some((s) => s.from <= p.at && p.at < s.until)).toBe(
        false
      )
  })

  it("an hour let pass doesn't roll forward: today's unkept plan is the whole day's", () => {
    const later = clockDay(known, at(MON, 20), CLOCK_POLICY)
    expect(later.planned.map((p) => p.at.getTime())).toEqual(
      day.planned.map((p) => p.at.getTime())
    )
  })

  it("a planned practice already done that day says so", () => {
    const first = day.planned.at(0)
    if (first === undefined) throw new Error("nothing planned")
    const from = minuteOf(first.at)
    const done = clockDay(
      {
        ...known,
        happened: {
          ...known.happened,
          checkIns: [
            said({
              from: MON * DAY + 6 * 60,
              until: MON * DAY + 6 * 60 + 30,
              kind: "practice",
              practice: first.practice,
            }),
          ],
        },
      },
      at(MON, 12),
      CLOCK_POLICY
    )
    expect(done.planned.find((p) => minuteOf(p.at) === from)?.done).toBe(true)
    expect(first.done).toBe(false)
  })

  it("a practice corrected to another at the same minute is no longer done", () => {
    const first = day.planned.at(0)
    if (first === undefined) throw new Error("nothing planned")
    const other = first.practice === "topik" ? "interview" : "topik"
    const from = MON * DAY + 6 * 60
    const was = said({
      from,
      until: from + 30,
      kind: "practice",
      practice: first.practice,
      recordedAt: from + 30,
    })
    const corrected = said({
      from,
      until: from + 30,
      kind: "practice",
      practice: other,
      recordedAt: from + 60,
    })
    const read = clockDay(
      {
        ...known,
        happened: { ...known.happened, checkIns: [was, corrected] },
      },
      at(MON, 12),
      CLOCK_POLICY
    )
    expect(read.planned.find((p) => p.practice === first.practice)?.done).toBe(
      false
    )
  })

  it("an hour the owner skipped is not reminded of; another practice's skip leaves it", () => {
    const first = day.planned.at(0)
    if (first === undefined) throw new Error("nothing planned")
    const hour = minuteOf(first.at)
    const other = first.practice === "topik" ? "interview" : "topik"
    const read = (practice: typeof first.practice): ReadonlyArray<number> =>
      clockDay(
        {
          ...known,
          happened: {
            ...known.happened,
            skips: [{ hour, practice, why: "tired" }],
          },
        },
        now,
        CLOCK_POLICY
      ).planned.map((p) => minuteOf(p.at))
    expect(read(first.practice)).not.toContain(hour)
    expect(read(other)).toContain(hour)
  })

  it("a minute and its instant agree", () => {
    expect(minuteOf(instantOf(at(MON, 19, 25)))).toBe(at(MON, 19, 25))
  })
})
