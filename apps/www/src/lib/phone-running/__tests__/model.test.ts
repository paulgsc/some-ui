/** How a phone's report is made of what it is told, and whether it goes (#4345). */
import { describe, expect, it } from "vitest"

import { NOT_KEPT_WORDS } from "@/lib/not-kept/words"
import type { RunningParts, Told } from "@/lib/phone-running/model"
import {
  isNews,
  outcomeOf,
  reportOf,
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

describe("whether a report goes", () => {
  const told: Told = { pairing: "p", kept: "x" }

  it("goes when it differs from what this pairing's home kept", () => {
    expect(isNews(null, "x", "p")).toBe(true)
    expect(isNews(told, "x", "p")).toBe(false)
    expect(isNews(told, "y", "p")).toBe(true)
    expect(isNews(told, "x", "another")).toBe(true)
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
