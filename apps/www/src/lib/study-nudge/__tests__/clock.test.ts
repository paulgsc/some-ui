/**
 * CLK10 (#3713): Clock's day as a case of the one study reminder. Its guessed
 * sleep is the quiet hours, a nudge comes only as a planned hour starts and
 * names the practice, and "studied today" and the cooldown still hold.
 */
import { describe, expect, it } from "vitest"

import type {
  ClockDay,
  NudgeDecision,
  NudgePreferences,
} from "@/lib/study-nudge/index"
import {
  decideNudge,
  DEFAULT_NUDGE_PREFERENCES,
  PLANNED_NUDGE_MINUTES,
} from "@/lib/study-nudge/index"
import { nextNudge } from "@/lib/study-nudge/schedule"
import type { SessionRecord } from "@/lib/tenant/types"

const PREFS: NudgePreferences = { ...DEFAULT_NUDGE_PREFERENCES, enabled: true }
const at = (hour: number, minute = 0, day = 15): Date =>
  new Date(2026, 2, day, hour, minute)

/** Clock planned TOPIK at 19:00 and guesses sleep 00:00–07:00 tonight and tomorrow. */
const CLOCK: ClockDay = {
  planned: [{ at: at(19), practice: "topik", done: false }],
  asleep: [
    { from: at(0), until: at(7) },
    { from: at(0, 0, 16), until: at(7, 0, 16) },
  ],
}

const decide = (
  now: Date,
  over: {
    lastNudgeAt?: string | null
    sessions?: ReadonlyArray<SessionRecord>
  } = {}
): NudgeDecision =>
  decideNudge({
    sessions: over.sessions ?? [],
    now,
    pageVisible: false,
    lastNudgeAt: over.lastNudgeAt ?? null,
    preferences: PREFS,
    clock: CLOCK,
  })

describe("CLN1: with Clock, a nudge comes only as a planned hour starts, and names its practice", () => {
  it("at the planned hour's start, and within its first minutes", () => {
    for (const now of [at(19), at(19, PLANNED_NUDGE_MINUTES - 1)])
      expect(decide(now)).toEqual({
        kind: "nudge",
        for: { k: "planned", practice: "topik" },
        title: "TOPIK is planned now",
        body: "Clock planned this hour for it.",
      })
  })

  it("not before it, nor once its first minutes are gone", () => {
    expect(decide(at(18, 59))).toEqual({
      kind: "silent",
      reason: "not-planned-now",
    })
    expect(decide(at(19, PLANNED_NUDGE_MINUTES))).toEqual({
      kind: "silent",
      reason: "not-planned-now",
    })
  })

  it("Clock's guessed sleep is the quiet hours: 23:00 is not quiet, 03:00 is", () => {
    expect(decide(at(3))).toEqual({
      kind: "silent",
      reason: "asleep",
    })
    expect(decide(at(23))).toEqual({
      kind: "silent",
      reason: "not-planned-now",
    })
  })

  it("the cooldown holds", () => {
    expect(decide(at(19), { lastNudgeAt: at(17).toISOString() })).toEqual({
      kind: "silent",
      reason: "cooling-down",
    })
  })

  it("studied today is the planned practice done that day by Clock's count, not another study session", () => {
    const studied = {
      id: "s",
      name: "Korean review",
      status: "completed",
      activities: [],
      scenes: [],
      layoutMode: "basic",
      totalDurationMs: 600_000,
      createdAt: at(9).toISOString(),
      updatedAt: at(10).toISOString(),
      startedAt: at(9).toISOString(),
      completedAt: at(10).toISOString(),
    } satisfies SessionRecord
    expect(decide(at(19), { sessions: [studied] }).kind).toBe("nudge")
    const done = decideNudge({
      sessions: [],
      now: at(19),
      pageVisible: false,
      lastNudgeAt: null,
      preferences: PREFS,
      clock: {
        ...CLOCK,
        planned: [{ at: at(19), practice: "topik", done: true }],
      },
    })
    expect(done).toEqual({ kind: "silent", reason: "studied-today" })
  })

  it("leaving a few minutes into a planned hour still nudges, a minute on", () => {
    const next = nextNudge(
      { sessions: [], preferences: PREFS, lastNudgeAt: null, clock: CLOCK },
      at(19, 5)
    )
    expect(next?.at).toEqual(at(19, 6))
  })

  it("plans nothing ahead: no nudge to schedule", () => {
    expect(
      nextNudge(
        {
          sessions: [],
          preferences: PREFS,
          lastNudgeAt: null,
          clock: { planned: [], asleep: [] },
        },
        at(12)
      )
    ).toBeNull()
  })

  it("schedules the next nudge for the planned hour's start", () => {
    const next = nextNudge(
      { sessions: [], preferences: PREFS, lastNudgeAt: null, clock: CLOCK },
      at(12, 3)
    )
    expect(next?.at).toEqual(at(19))
    expect(next?.decision.for).toEqual({ k: "planned", practice: "topik" })
  })
})
