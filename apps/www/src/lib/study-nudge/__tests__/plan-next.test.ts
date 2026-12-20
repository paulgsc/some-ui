/**
 * CLK15 (#3761): the reminder reads Clock's day as Clock's screens do, the
 * practice home recorded included, so a practice already done there is not
 * asked for again.
 */
import { describe, expect, it, vi } from "vitest"

import type { ClockRecord } from "@/lib/clock/record"
import type { Recorded } from "@/lib/clock/types"

const held: {
  records: Array<ClockRecord>
  fromHome: Array<ClockRecord>
  recorded: Array<Recorded>
} = vi.hoisted(() => ({ records: [], fromHome: [], recorded: [] }))

vi.mock("@/lib/clock/records", () => ({
  clockRecords: (): Array<ClockRecord> => held.records,
}))
vi.mock("@/lib/clock/home-records", () => ({
  homeRecords: (): Array<ClockRecord> => held.fromHome,
}))
vi.mock("@/lib/clock/season-home", () => ({
  seasonGames: (): Array<never> => [],
}))
vi.mock("@/lib/clock/sittings-home", () => ({
  recordedPractice: (): Array<Recorded> => held.recorded,
}))

describe("CLS3: the reminder counts what home recorded", () => {
  it("marks a planned practice done once home recorded it that day", async () => {
    const { shiftRecord } = await import("@/lib/clock/facts")
    const { minuteOf } = await import("@/lib/clock/time")
    const { DAY, dayOf } = await import("@/lib/clock/types")
    const { readClockDay } = await import("@/lib/study-nudge/plan-next")
    const morning = new Date(2026, 11, 7, 7, 0)
    const today = dayOf(minuteOf(morning))
    held.records = [
      shiftRecord(
        today + 3,
        { k: "off" },
        {
          id: "r1",
          at: morning.toISOString(),
          now: minuteOf(morning),
        }
      ),
    ]
    const before = readClockDay(morning)
    const first = before?.planned.find(
      (p) => minuteOf(p.at) < (today + 1) * DAY
    )
    if (first === undefined) throw new Error("nothing planned today")
    expect(first.done).toBe(false)
    held.recorded = [
      {
        from: today * DAY + 6 * 60,
        minutes: 30,
        practice: first.practice,
        reached: "exercised",
      },
    ]
    const after = readClockDay(morning)
    expect(
      after?.planned.find((p) => p.at.getTime() === first.at.getTime())?.done
    ).toBe(true)
  })
})

describe("TP1: the reminder reads what another phone told home", () => {
  it("reads Clock's day on a phone that kept nothing itself, from home's copy", async () => {
    const { shiftRecord } = await import("@/lib/clock/facts")
    const { minuteOf } = await import("@/lib/clock/time")
    const { dayOf } = await import("@/lib/clock/types")
    const { readClockDay } = await import("@/lib/study-nudge/plan-next")
    const morning = new Date(2026, 11, 7, 7, 0)
    held.records = []
    held.recorded = []
    held.fromHome = []
    expect(readClockDay(morning)).toBeNull()
    held.fromHome = [
      shiftRecord(
        dayOf(minuteOf(morning)) + 3,
        { k: "off" },
        { id: "a1", at: morning.toISOString(), now: minuteOf(morning) }
      ),
    ]
    expect(readClockDay(morning)).not.toBeNull()
  })
})
