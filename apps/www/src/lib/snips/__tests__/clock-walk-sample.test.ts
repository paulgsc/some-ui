import daySample from "@tests/walk/clock-day.json"
/** The Clock walks' sample files are their generator's output (`tests/walk/clock-morning.ts`). */
import {
  CLOCK_DAY_START,
  clockDayRecords,
  clockDaySample,
  clockJumpSample,
  clockMorning,
  clockProjectsMorning,
  clockWalkSample,
  FROZEN_MINUTE,
} from "@tests/walk/clock-morning"
import sample from "@tests/walk/clock-morning.json"
import jumpSample from "@tests/walk/clock-projects.json"
import { describe, expect, it } from "vitest"

import { fillLines } from "@/lib/clock/correct"
import { dayView, modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { Task } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import { nowOf } from "@/lib/clock/now-say"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import type { SensedPlace } from "@/lib/clock/sensors"
import { utcInstantOf } from "@/lib/clock/time"
import { policyOf } from "@/lib/clock/tune"
import { dayOf } from "@/lib/clock/types"

describe("the Clock walk's story sample", () => {
  it("is the generator's output, every record one Clock reads", () => {
    expect(sample).toEqual(clockWalkSample())
    expect(clockMorning().every(isClockRecord)).toBe(true)
  })
})

/** What Now reads over `records` at `now`, as the screen does. */
const nowAt = (
  records: ReadonlyArray<ClockRecord>,
  now: number,
  placeNow: SensedPlace | null = null
): NowRead => {
  const known = fold(records)
  return nowOf(dayView(dayOf(now), known, now, policyOf(known)), placeNow)
}

describe("the time-jump probe's sample (C2425)", () => {
  const morning = clockProjectsMorning()
  // My projects said from the frozen minute, as the walk's "Now" saves it.
  const started = [
    ...morning,
    modeRecord("home/projects", { from: FROZEN_MINUTE }, morning, {
      id: "probe",
      at: utcInstantOf(FROZEN_MINUTE),
      now: FROZEN_MINUTE,
    }),
  ]

  it("is the generator's output, every record one Clock reads", () => {
    expect(jumpSample).toEqual(clockJumpSample())
    expect(morning.every(isClockRecord)).toBe(true)
  })

  it("keeps the walk's first taps: Clock guesses a step of Getting up at 9:30", () => {
    const read = nowAt(morning, FROZEN_MINUTE)
    expect(read.holding).toBeNull()
    expect(read.proposal.task.startsWith("home/wake/")).toBe(true)
  })

  it("holds My projects for its usual hour, then reads it stale with its end unknown, past where the jump lands", () => {
    const within = nowAt(started, FROZEN_MINUTE + 1)
    expect(within.holding?.task).toBe("home/projects")
    expect(within.holding?.usual).toBe(60)
    // The jump: two hours on from about 9:31.
    const past = nowAt(started, FROZEN_MINUTE + 121)
    expect(past.holding).toBeNull()
    expect(past.reported?.checkIn.mode).toBe("home/projects")
    expect(past.reported?.stale).toBe(true)
    // Clock guesses something else there, so the walk can change it back.
    expect(past.proposal.task).not.toBe("home/projects")
  })
})

describe("the whole-day walk's sample (C2428)", () => {
  const day = dayOf(CLOCK_DAY_START)
  const t = (hh: number, mm: number): number => day * 1440 + hh * 60 + mm
  /** The day as the walk says it: each start kept as Now's Save start keeps one. */
  const saidBy = (upTo: number): ReadonlyArray<ClockRecord> => {
    // What is said, from when, and when the walk says it, at the times
    // clock-day.ts sets the device's clock to: some are said five minutes
    // after they began, by "5 min ago".
    const starts: ReadonlyArray<[Task, number, number]> = [
      ["home/wake/in-bed", t(6, 30), t(6, 30)],
      ["car", t(7, 45), t(7, 50)],
      ["work/working", t(8, 15), t(8, 20)],
      ["work/working", t(12, 55), t(12, 55)],
      ["car", t(17, 0), t(17, 5)],
      ["home/leisure", t(17, 35), t(17, 40)],
      ["home/study/topik", t(19, 45), t(19, 45)],
      ["home/sleep/prepare/teeth", t(22, 25), t(22, 25)],
    ]
    return starts
      .filter(([, , saidAt]) => saidAt <= upTo)
      .reduce<Array<ClockRecord>>(
        (out, [task, from], i) => [
          ...out,
          modeRecord(task, { from }, out, {
            id: `said-${String(i)}`,
            at: utcInstantOf(from),
            now: from,
          }),
        ],
        [...clockDayRecords()]
      )
  }

  it("is the generator's output, every record one Clock reads", () => {
    expect(daySample).toEqual(clockDaySample())
    expect(clockDayRecords().every(isClockRecord)).toBe(true)
  })

  it("gives Fill in, back at work, the lunch as its last line: the line the walk ticks", () => {
    const now = t(12, 56)
    const said = saidBy(now)
    const known = fold(said)
    const lines = fillLines(dayView(day, known, now, policyOf(known)))
    const last = lines.at(-1)
    expect(last?.from).toBeLessThanOrEqual(t(12, 30))
    expect(last?.until).toBe(t(12, 55))
  })

  it("lands every arrival on Clock's guess, never on something it still holds, so the walk's tiles are there", () => {
    // Each arrival as the walk sets the device's clock to it.
    const arrivals = [
      t(6, 30),
      t(8, 20),
      t(12, 20),
      t(12, 55),
      t(17, 5),
      t(17, 40),
      t(19, 45),
      t(22, 25),
      t(23, 10),
    ]
    for (const now of arrivals) {
      const read = nowAt(saidBy(now - 1), now)
      expect(read.holding, `at ${String(now - day * 1440)}`).toBeNull()
    }
  })

  it("guesses the car while the stand-in has it sensed, so the walk saves each drive as Clock guesses it (WALK15)", () => {
    // In the car at 07:50 and 17:05, sensed as the car's edge tells Clock
    // (car.ts): the walk changes no tile there before saving.
    for (const now of [t(7, 50), t(17, 5)]) {
      const read = nowAt(saidBy(now - 1), now, "car")
      expect(read.holding, `at ${String(now - day * 1440)}`).toBeNull()
      expect(read.proposal.task, `at ${String(now - day * 1440)}`).toBe("car")
    }
  })
})
