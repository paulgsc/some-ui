/** How a phone's report is made of what it is told, and whether it goes (#4345). */
import { describe, expect, it } from "vitest"

import { NOT_KEPT_WORDS } from "@/lib/not-kept/words"
import type { RunningParts } from "@/lib/phone-running/model"
import {
  isNews,
  leftOf,
  outcomeOf,
  reportOf,
  toldNow,
  usedPercent,
} from "@/lib/phone-running/model"

const PARTS: RunningParts = {
  build: "a".repeat(40),
  builtAt: "2026-12-24T02:40:49Z",
  waiting: { "voiceNotes:game": 78, jobs: 0 },
  refused: { shelf: 0 },
  uncounted: ["studioVideos", "aph", "aph"],
  room: { usedPercent: 40, notKept: ["usage", "opened"] },
  off: ["usage", "microphone"],
  failures: { unreachable: 3 },
}

describe("a phone's report", () => {
  it("leaves out a count of none and sorts its lists, so one state is one report", () => {
    expect(reportOf(PARTS)).toEqual({
      schema: "some-ui.phone-running/1",
      build: "a".repeat(40),
      builtAt: "2026-12-24T02:40:49Z",
      waiting: { "voiceNotes:game": 78 },
      refused: {},
      uncounted: ["aph", "studioVideos"],
      room: { usedPercent: 40, notKept: ["opened", "usage"] },
      off: ["microphone", "usage"],
      failures: { unreachable: 3 },
    })
  })

  it("names nothing it couldn't keep in a way home refuses the report for, and a lost take as one thing", () => {
    const isThing = (name: string): name is keyof typeof NOT_KEPT_WORDS =>
      name in NOT_KEPT_WORDS
    const all = Object.keys(NOT_KEPT_WORDS).filter(isThing)
    const { notKept } = reportOf({
      ...PARTS,
      room: { usedPercent: 40, notKept: all },
    }).room
    // Home's own rule (paulgsc/server, `phone.rs`): 64 names of such letters.
    for (const name of notKept) expect(name).toMatch(/^[A-Za-z:-]{1,40}$/)
    expect(notKept.length).toBeLessThanOrEqual(64)
    expect(notKept.filter((name) => name.startsWith("take"))).toEqual(["take"])
    // A scene the person opened is told as the drama, which home lists.
    expect(notKept).not.toContain("scene")
    expect(notKept.filter((name) => name === "drama")).toEqual(["drama"])
  })

  it("counts no higher than home takes", () => {
    const { failures } = reportOf({ ...PARTS, failures: { unknown: 2e6 } })
    expect(failures).toEqual({ unknown: 1_000_000 })
  })

  it("says what it couldn't read as unknown, never as none", () => {
    const report = reportOf({
      ...PARTS,
      build: null,
      room: { usedPercent: null, notKept: [] },
      off: null,
    })
    expect(report.builtAt).toBeNull()
    expect(report.room.usedPercent).toBeNull()
    expect(report.off).toBeNull()
  })

  it("says the room used in tenths, full only when it is, and never past what home takes", () => {
    expect(usedPercent(0, 100)).toBe(0)
    expect(usedPercent(84, 100)).toBe(80)
    expect(usedPercent(99, 100)).toBe(90)
    expect(usedPercent(100, 100)).toBe(100)
    expect(usedPercent(5_000, 100)).toBe(1_000)
    expect(usedPercent(159, 100)).toBe(150)
    expect(usedPercent(5, 0)).toBe(0)
  })
})

describe("what is left on a phone (#4582)", () => {
  const TODAY = "2026-12-30"
  const left = (
    parts: Partial<Parameters<typeof leftOf>[0]>,
    before = {},
    tried = true
  ): ReturnType<typeof leftOf> =>
    leftOf(
      { waiting: {}, uncounted: [], made: {}, ...parts },
      { tried, before, today: TODAY }
    )

  it("is known only once it has tried to send, or where nothing waits", () => {
    const waiting = { clock: 1 }
    expect(left({ waiting }, {}, false)).toBeNull()
    expect(
      left({ waiting: { clock: 0 } }, { clock: "2026-12-01" }, false)
    ).toEqual({})
  })

  it("is since the phone first found it left, however long ago it was made", () => {
    const parts = { waiting: { clock: 2 }, made: { clock: "2026-08-01" } }
    expect(left(parts)).toEqual({ clock: TODAY })
    expect(left(parts, { clock: "2026-12-20" })).toEqual({
      clock: "2026-12-20",
    })
  })

  it("is never since before the oldest that waits was made: what was found before has gone", () => {
    const before = { clock: "2026-12-01", korean: "2026-12-01" }
    const waiting = { clock: 1, korean: 1 }
    expect(left({ waiting, made: { clock: "2026-12-29" } }, before)).toEqual({
      clock: "2026-12-29",
      // Nothing says when its own were made.
      korean: "2026-12-01",
    })
    // Not all of it was counted, so an older one may wait there.
    expect(
      left(
        {
          waiting: { clock: 1 },
          made: { clock: "2026-12-29" },
          uncounted: ["clock"],
        },
        before
      )
    ).toEqual({ clock: "2026-12-01" })
  })

  it("never says a kind it can't count is left, nor that nothing is while it last found some", () => {
    const uncounted = ["shelf", "aph"] as const
    const before = { aph: "2026-12-20" }
    for (const tried of [true, false]) {
      expect(left({ uncounted }, before, tried)).toBeNull()
      expect(left({ uncounted }, { clock: "2026-12-20" }, tried)).toEqual({})
    }
    expect(left({ uncounted, waiting: { clock: 1 } }, before)).toEqual({
      clock: TODAY,
    })
  })

  it("never says a day to come", () => {
    const waiting = { clock: 1 }
    expect(left({ waiting, made: { clock: "2027-01-05" } })).toEqual({
      clock: TODAY,
    })
    expect(left({ waiting }, { clock: "2027-01-05" })).toEqual({
      clock: TODAY,
    })
  })
})

describe("whether a report goes", () => {
  const report = reportOf(PARTS)
  const DAY = "2026-12-30"
  const told = toldNow(report, null, "p", DAY)

  it("goes when it differs from what this pairing's home kept", () => {
    expect(isNews(null, report, "p", DAY)).toBe(true)
    expect(isNews(told, report, "p", DAY)).toBe(false)
    const other = { ...report, waiting: { clock: 9 } }
    expect(isNews(told, other, "p", DAY)).toBe(true)
    expect(isNews(told, report, "another", DAY)).toBe(true)
  })

  it("goes once a day with what is left, and not for a telling that can't say (#4582)", () => {
    const left = { ...report, oldest: { clock: "2026-12-20" } }
    expect(isNews(told, left, "p", DAY)).toBe(true)
    const said = toldNow(left, told, "p", DAY)
    expect(isNews(said, left, "p", DAY)).toBe(false)
    expect(isNews(said, left, "p", "2026-12-31")).toBe(true)
    expect(isNews(said, report, "p", "2026-12-31")).toBe(false)
    expect(isNews(said, { ...report, oldest: {} }, "p", DAY)).toBe(true)
    // One it couldn't count then keeps the day it was found.
    const aph = { ...report, uncounted: [], oldest: { aph: "2026-12-20" } }
    const found = toldNow(aph, null, "p", DAY)
    expect(toldNow(left, found, "p", DAY).left?.days).toEqual({
      aph: "2026-12-20",
      clock: "2026-12-20",
    })
    const counted = { ...left, uncounted: [] }
    expect(toldNow(counted, found, "p", DAY).left?.days).toEqual({
      clock: "2026-12-20",
    })
    // What an older build remembered, of the same report.
    expect(told.kept).toBe(JSON.stringify(report))
    expect(toldNow(report, said, "another", DAY).left).toBeNull()
  })

  it.each([
    [204, "kept"],
    [404, "refused"],
    [405, "refused"],
    [422, "refused"],
    [401, "owed"],
    [429, "owed"],
    [500, "owed"],
    [503, "owed"],
  ] as const)("reads home's %i as %s", (status, outcome) => {
    expect(outcomeOf({ kind: "answered", status })).toBe(outcome)
  })

  it("owes one home never answered", () => {
    for (const kind of ["busy", "unreachable", "unpaired"] as const) {
      expect(outcomeOf({ kind })).toBe("owed")
    }
  })
})
