import { describe, expect, it } from "vitest"

import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { instantOf, minuteOf } from "@/lib/clock/time"
import { DAY, STEP } from "@/lib/clock/types"

import { at, facts } from "./world"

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

  it("a minute and its instant agree", () => {
    expect(minuteOf(instantOf(at(MON, 19, 25)))).toBe(at(MON, 19, 25))
  })
})
