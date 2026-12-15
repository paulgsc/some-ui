/** The Clock walk's sample file is its generator's output (`tests/walk/clock-morning.ts`). */
import { clockMorning, clockWalkSample } from "@tests/walk/clock-morning"
import sample from "@tests/walk/clock-morning.json"
import { describe, expect, it } from "vitest"

import { isClockRecord } from "@/lib/clock/record"

describe("the Clock walk's story sample", () => {
  it("is the generator's output, every record one Clock reads", () => {
    expect(sample).toEqual(clockWalkSample())
    expect(clockMorning().every(isClockRecord)).toBe(true)
  })
})
