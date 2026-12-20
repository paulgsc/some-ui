/**
 * When the points recede (RR24, RR33): a point's take under way has the
 * card to itself; a take of what's in the way at the voice step is no
 * point's, so the points stay as they are under it.
 */
import { pointRecording } from "@rust-rounds/components/point-takes"
import type { WeekState } from "@rust-rounds/lib/week-play/spec"
import { ONE_TAKE } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"
import { describe, expect, it } from "vitest"

const idle = simulatedPattern({ options: ONE_TAKE }).pattern.getSnapshot()

const busy = (on: boolean): Pick<WeekState, "busy"> => ({ busy: on })

describe("when the points recede", () => {
  it("recede for a point's take, never for one of what's in the way", () => {
    expect(
      pointRecording(busy(true), { ...idle, answers: "2026-w46:QM-311:2" })
    ).toBe(true)
    expect(
      pointRecording(busy(true), {
        ...idle,
        answers: "2026-w46:QM-311:voice:friction",
      })
    ).toBe(false)
    expect(pointRecording(busy(false), idle)).toBe(false)
  })
})
