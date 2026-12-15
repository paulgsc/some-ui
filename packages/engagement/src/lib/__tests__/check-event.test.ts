import { checkEvent, isEventShape } from "@engagement/lib/check-event"
import type { VisitEnding } from "@engagement/lib/events"
import { endingOf, VISIT_ENDINGS } from "@engagement/lib/events"
import { PIPELINES } from "@engagement/lib/pipelines"
import { describe, expect, it } from "vitest"

const AT = "2026-11-03T08:15:00.000Z"
const EARLIER = "2026-11-03T08:10:00Z"

const base = {
  pipeline: "topik",
  affordance: "routine-lens",
  surface: "apk",
  at: AT,
} as const

describe("how a visit ends", () => {
  it("ends a visit with the first ending that applies", () => {
    expect(endingOf(new Set<VisitEnding>(["left-the-app", "put-away"]))).toBe(
      "put-away"
    )
    expect(endingOf(new Set<VisitEnding>(["moved-on", "took-another"]))).toBe(
      "took-another"
    )
    expect(endingOf(new Set())).toBeUndefined()
    for (const { id } of VISIT_ENDINGS) expect(endingOf(new Set([id]))).toBe(id)
  })
})

describe("checkEvent: what an event may carry", () => {
  it.each([
    { ...base, kind: "offered" },
    { ...base, kind: "taken" },
    {
      ...base,
      pipeline: "study",
      affordance: "resume",
      surface: "web",
      kind: "taken",
    },
    { ...base, kind: "passed-over", offeredAt: EARLIER, ending: "moved-on" },
    { ...base, kind: "left", startedAt: EARLIER, place: "your-turn" },
    {
      ...base,
      affordance: "sentence-feedback",
      kind: "said",
      answer: "too-easy",
    },
  ])("keeps a $kind of the registry's", (event) => {
    expect(checkEvent(event, PIPELINES)).toEqual({ ok: true, event })
  })

  it.each([
    ["words", { ...base, kind: "taken", text: "안녕하세요" }, "text"],
    ["audio", { ...base, kind: "taken", audio: "UklGRg==" }, "audio"],
    ["item content", { ...base, kind: "offered", item: "scene 3" }, "item"],
    [
      "a place that is free text",
      {
        ...base,
        kind: "left",
        startedAt: EARLIER,
        place: "line 4: 감사합니다",
      },
      "place",
    ],
    [
      "an answer that is free text",
      {
        ...base,
        affordance: "sentence-feedback",
        kind: "said",
        answer: "the sentences were boring",
      },
      "answer",
    ],
    [
      "an ending off the list",
      { ...base, kind: "passed-over", offeredAt: EARLIER, ending: "bored" },
      "ending",
    ],
    ["came back", { ...base, kind: "came-back" }, "kind"],
    [
      "an affordance on the wrong surface",
      { ...base, surface: "web", kind: "taken" },
      "affordance",
    ],
    [
      "an affordance the registry lacks",
      { ...base, affordance: "flashcards", kind: "taken" },
      "affordance",
    ],
    [
      "a kind its affordance does not emit",
      { ...base, kind: "said", answer: "too-easy" },
      "kind",
    ],
    [
      "a start after its end",
      {
        ...base,
        kind: "left",
        startedAt: "2026-11-03T09:00:00Z",
        place: "echo",
      },
      "startedAt",
    ],
    ["a time that is not UTC", { ...base, at: "Nov 3", kind: "taken" }, "at"],
    [
      "a missing field",
      { ...base, kind: "passed-over", ending: "moved-on" },
      "offeredAt",
    ],
  ])("refuses %s", (_, event, field) => {
    const checked = checkEvent(event, PIPELINES)
    expect(checked.ok).toBe(false)
    if (!checked.ok)
      expect(checked.problems.some((p) => p.includes(field))).toBe(true)
  })

  it("takes a left's next: one of its places, or another screen of its pipeline (#3367)", () => {
    const left = {
      pipeline: "jobs",
      affordance: "todays-pick",
      surface: "apk",
      at: AT,
      kind: "left",
      startedAt: EARLIER,
      place: "read",
    } as const
    for (const next of [
      "decide",
      "today.today",
      "todays-pick.read",
      "elsewhere",
    ]) {
      const checked = checkEvent({ ...left, next }, PIPELINES)
      expect(checked).toEqual({ ok: true, event: { ...left, next } })
    }
    expect(checkEvent(left, PIPELINES)).toEqual({ ok: true, event: left })
    // Another kind's extra is no field of this one.
    expect(
      checkEvent({ ...base, kind: "taken", next: "decide" }, PIPELINES).ok
    ).toBe(false)
    for (const next of [
      "today",
      "topik.routine-lens",
      "went back to Today",
      ["decide"],
    ]) {
      const checked = checkEvent({ ...left, next }, PIPELINES)
      expect(checked.ok).toBe(false)
      if (!checked.ok) expect(checked.problems.join()).toContain("next:")
    }
  })

  describe("ENT1: a way into a practice, and the entry its practice carries (RD3b, C2390)", () => {
    const ENTRY = "6f1d1c4e-3a52-4b8e-9a0f-0c2c6a1d8b11"
    const entered = {
      pipeline: "topik",
      affordance: "practice-entry",
      surface: "apk",
      at: AT,
      kind: "entered",
      entry: ENTRY,
      route: "clock-offer",
      launch: "cold",
    } as const

    it.each([
      entered,
      { ...entered, offer: "planned-hour-topik-29400000-29400060" },
      { ...entered, route: "direct", launch: "warm" },
      { ...entered, route: "reminder", launch: "unknown" },
      { ...entered, route: "other" },
      { ...entered, route: "unknown" },
      {
        ...base,
        affordance: "routine-read-aloud",
        kind: "taken",
        entry: ENTRY,
      },
      {
        ...base,
        kind: "left",
        startedAt: EARLIER,
        place: "echo",
        entry: ENTRY,
      },
    ])("keeps $kind with its way in", (event) => {
      expect(checkEvent(event, PIPELINES)).toEqual({ ok: true, event })
      expect(isEventShape(event)).toBe(true)
    })

    it.each([
      ["a route off the list", { ...entered, route: "widget" }, "route"],
      ["a launch off the list", { ...entered, launch: "hot" }, "launch"],
      [
        "an offer on a way in that was no suggestion",
        { ...entered, route: "direct", offer: "planned-hour-topik-1-2" },
        "offer",
      ],
      [
        "an offer that is words",
        { ...entered, offer: "Practice that fits now" },
        "offer",
      ],
      ["an entry that is words", { ...entered, entry: "from Clock" }, "entry"],
      ["a way in with no entry", { ...entered, entry: undefined }, "entry"],
      [
        "an entry on a kind that never carries one",
        { ...base, kind: "offered", entry: ENTRY },
        "entry",
      ],
      [
        "a way in named by an affordance that is no way in",
        { ...entered, affordance: "routine-lens" },
        "kind",
      ],
      [
        "a route on a taken",
        { ...base, kind: "taken", route: "direct" },
        "route",
      ],
    ])("refuses %s", (_, event, field) => {
      const value = Object.fromEntries(
        Object.entries(event).filter(([, v]) => v !== undefined)
      )
      const checked = checkEvent(value, PIPELINES)
      expect(checked.ok).toBe(false)
      if (!checked.ok)
        expect(checked.problems.some((p) => p.includes(field))).toBe(true)
      // Which affordance is a way in is the registry's, which a read back
      // doesn't hold; every other refusal is its shape's.
      if (field !== "kind") expect(isEventShape(value)).toBe(false)
    })
  })

  it("refuses what is not an event at all", () => {
    expect(checkEvent(null, PIPELINES).ok).toBe(false)
    expect(checkEvent(["taken"], PIPELINES).ok).toBe(false)
  })
})

describe("isEventShape: an event read back, with no registry", () => {
  const taken = { kind: "taken", ...base } as const
  it("takes an event of any affordance id, and nothing beyond its kind's shape", () => {
    expect(isEventShape({ ...taken, affordance: "since-retired" })).toBe(true)
    expect(isEventShape({ ...taken, words: "said aloud" })).toBe(false)
    expect(isEventShape({ ...taken, affordance: "The lens" })).toBe(false)
    expect(isEventShape({ ...taken, surface: "ios" })).toBe(false)
    const left = { ...base, kind: "left", startedAt: EARLIER, place: "quiz" }
    expect(isEventShape(left)).toBe(true)
    expect(isEventShape({ ...left, next: "today.today" })).toBe(true)
  })

  it("takes only instants that name a real time, as home does", () => {
    for (const at of ["2026-11-03T24:00:00Z", "2026-02-30T00:00:00Z"]) {
      expect(isEventShape({ ...taken, at })).toBe(false)
      expect(checkEvent({ ...taken, at }, PIPELINES).ok).toBe(false)
    }
    expect(isEventShape({ ...taken, at: EARLIER })).toBe(true)
  })
})
