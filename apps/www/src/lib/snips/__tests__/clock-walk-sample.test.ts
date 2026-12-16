/** The Clock walks' sample files are their generator's output (`tests/walk/clock-morning.ts`). */
import {
  clockJumpSample,
  clockMorning,
  clockProjectsMorning,
  clockWalkSample,
  FROZEN_MINUTE,
} from "@tests/walk/clock-morning"
import sample from "@tests/walk/clock-morning.json"
import jumpSample from "@tests/walk/clock-projects.json"
import { describe, expect, it } from "vitest"

import { dayView, modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { NowRead } from "@/lib/clock/now-say"
import { nowOf } from "@/lib/clock/now-say"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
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
const nowAt = (records: ReadonlyArray<ClockRecord>, now: number): NowRead => {
  const known = fold(records)
  return nowOf(dayView(dayOf(now), known, now, policyOf(known)), null)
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
