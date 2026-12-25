import { describe, expect, it } from "vitest"

import {
  currentInterview,
  otherSessions,
  sessionToPlay,
} from "@/lib/interview-week/sessions"
import type { HeldInterview } from "@/lib/interview-week/store"

import { STEP, WEEK_2 } from "./fixture"

const held = (week: HeldInterview["week"]): HeldInterview => ({
  week,
  sha256: "a".repeat(64),
})

/** A second step, the day after the first. */
const LATER = held({
  ...STEP,
  id: "step-mail-2",
  occasion: {
    for: "step",
    outcomeId: "mail-2",
    kind: "interview",
    on: "2026-11-25",
    research: [],
  },
  due: "2026-11-25T23:59:00-08:00",
})

const ALL = [held(STEP), LATER, held(WEEK_2)]
const TUESDAY = Date.parse("2026-11-17T18:00:00Z")

describe("which session the interview pages play (#3844)", () => {
  it("plays the week unless a held session is chosen, and never a step in the week's place", () => {
    expect(currentInterview(ALL, TUESDAY)?.week.id).toBe("2026-w47")
    expect(sessionToPlay(ALL, TUESDAY, null)?.week.id).toBe("2026-w47")
    expect(sessionToPlay(ALL, TUESDAY, "step-mail-2")?.week.id).toBe(
      "step-mail-2"
    )
    expect(sessionToPlay([held(STEP)], TUESDAY, STEP.id)?.week.id).toBe(STEP.id)
    // Never another in the place of one not held (OPN1).
    expect(sessionToPlay(ALL, TUESDAY, "step-gone")).toBeNull()
    expect(sessionToPlay([], TUESDAY, "step-gone")).toBeNull()
    expect(sessionToPlay([], TUESDAY, null)).toBeNull()
    // With no week held, the nearest step's.
    expect(sessionToPlay([LATER, held(STEP)], TUESDAY, null)?.week.id).toBe(
      "step-mail-1"
    )
  })

  it("plays the nearest open step over a week that has closed, and the closed week when nothing is open", () => {
    const MONDAY_AFTER = Date.parse("2026-11-23T17:00:00Z")
    expect(sessionToPlay(ALL, MONDAY_AFTER, null)?.week.id).toBe("step-mail-1")
    expect(
      otherSessions(ALL, MONDAY_AFTER, "step-mail-1").map(({ week }) => week.id)
    ).toEqual(["step-mail-2"])
    const LATE = Date.parse("2026-11-27T17:00:00Z")
    expect(sessionToPlay(ALL, LATE, null)?.week.id).toBe("2026-w47")
  })

  it("offers the week and each step still ahead beside the one playing, nearest first", () => {
    expect(
      otherSessions(ALL, TUESDAY, "2026-w47").map(({ week }) => week.id)
    ).toEqual(["step-mail-1", "step-mail-2"])
    expect(
      otherSessions(ALL, TUESDAY, "step-mail-1").map(({ week }) => week.id)
    ).toEqual(["2026-w47", "step-mail-2"])
    // Once its day has passed, a step's session is no longer offered.
    const after = Date.parse("2026-11-25T09:00:00Z")
    expect(
      otherSessions(ALL, after, "2026-w47").map(({ week }) => week.id)
    ).toEqual(["step-mail-2"])
  })
})
