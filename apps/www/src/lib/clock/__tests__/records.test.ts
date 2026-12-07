/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest"

import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { cellsOf, isClockRecord, runsOf } from "@/lib/clock/record"
import {
  CLOCK_NOTE_MAX,
  clockRecords,
  keepClockRecord,
} from "@/lib/clock/records"

import { ONE_OF_EACH } from "./one-of-each"
import { at, facts } from "./world"

describe("CLR1: a kept plan's runs make the same day back", () => {
  for (let day = 0; day < 14; day++) {
    it(`day ${String(day)}`, () => {
      const cells = freeze(day, facts(), CLOCK_POLICY, 0).cells
      expect(cellsOf(runsOf(cells))).toEqual(cells)
    })
  }

  const short: ReadonlyArray<[string, ReadonlyArray<[number, null]>]> = [
    ["one step short", [[287, null]]],
    ["far too many, without building them", [[1e10, null]]],
  ]
  it.each(short)("runs %s are not a plan", (_, cells) => {
    expect(cellsOf(cells)).toBeNull()
    const plan = ONE_OF_EACH.find((r) => r.kind === "plan")
    expect(isClockRecord({ ...plan, body: { ...plan?.body, cells } })).toBe(
      false
    )
  })
})

describe("CLR2: every record Clock keeps reads back as a record, and nothing else does", () => {
  for (const record of ONE_OF_EACH) {
    it(`${record.kind} ${record.id}`, () => {
      expect(isClockRecord(JSON.parse(JSON.stringify(record)))).toBe(true)
    })
  }

  it.each([
    ["an unknown kind", { kind: "mood" }],
    ["a day that is not whole", { day: 0.5 }],
    ["no id", { id: "" }],
    ["an id too long", { id: "x".repeat(65) }],
    ["a time that is not one", { recordedAt: "soon" }],
    ["a time not written as an ISO instant", { recordedAt: "Dec 7 2026" }],
    ["a body of another kind", { kind: "skip" }],
  ])("refuses %s", (_, change) => {
    expect(isClockRecord({ ...ONE_OF_EACH[0], ...change })).toBe(false)
  })

  it.each([
    [
      "a span that ends before it starts",
      5,
      { from: at(0, 8), until: at(0, 7), predictor: "sleep" },
    ],
    ["a day off that says more", 3, { off: true, from: 0 }],
    [
      "practice without which",
      0,
      { ...ONE_OF_EACH[0]?.body, practice: undefined },
    ],
    [
      "a way of saying it as a list",
      0,
      { ...ONE_OF_EACH[0]?.body, via: ["tap"] },
    ],
  ] as const)("refuses a body with %s", (_, i, body) => {
    expect(isClockRecord({ ...ONE_OF_EACH[i], body })).toBe(false)
  })
})

describe("CLR3: the phone only adds records: one id holds one record for good", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("keeps each once, oldest first, and refuses a different record under a kept id", () => {
    for (const record of ONE_OF_EACH)
      expect(keepClockRecord(record)).toBe("kept")
    expect(keepClockRecord(ONE_OF_EACH[0])).toBe("kept")
    const rewritten: ClockRecord = {
      id: "w1",
      kind: "shift",
      day: 0,
      recordedAt: "2026-12-07T09:00:00.000Z",
      body: { off: true },
    }
    expect(keepClockRecord(rewritten)).toBe("taken")
    expect(clockRecords()).toEqual(ONE_OF_EACH)
  })

  it("refuses a record that would not read back, rather than keep it and lose it", () => {
    const first = ONE_OF_EACH[0]
    if (first.kind !== "check-in") throw new Error("fixture")
    const empty: ClockRecord = {
      ...first,
      id: "c2",
      body: { ...first.body, until: first.body.from },
    }
    expect(keepClockRecord(empty)).toBe("malformed")
    expect(keepClockRecord({ ...first, id: "x".repeat(65) })).toBe("malformed")
    const ids = clockRecords().map((r) => r.id)
    expect(ids).not.toContain("c2")
    expect(ids).not.toContain("x".repeat(65))
  })

  it("keeps text cut mid-character as home can store it, the cut half made U+FFFD", () => {
    const skip = ONE_OF_EACH[1]
    if (skip.kind !== "skip") throw new Error("fixture")
    const cut = "Too tired \uD83D"
    expect(
      keepClockRecord({ ...skip, id: "s2", body: { ...skip.body, why: cut } })
    ).toBe("kept")
    const kept = clockRecords().find((r) => r.id === "s2")
    expect(kept?.kind === "skip" && kept.body.why).toBe("Too tired \uFFFD")
  })

  it("refuses a note longer than the field takes, so home never refuses one for its size", () => {
    const event = ONE_OF_EACH[4]
    if (event.kind !== "event") throw new Error("fixture")
    const note = (n: number): ClockRecord => ({
      ...event,
      id: `e-${String(n)}`,
      body: { ...event.body, note: "x".repeat(n) },
    })
    expect(keepClockRecord(note(CLOCK_NOTE_MAX))).toBe("kept")
    expect(keepClockRecord(note(CLOCK_NOTE_MAX + 1))).toBe("too-long")
  })

  it("refuses a record past home's 64 KiB, which home would never take", () => {
    const plan = ONE_OF_EACH[6]
    if (plan.kind !== "plan") throw new Error("fixture")
    const label = "가".repeat(100)
    const cells = Array.from(
      { length: 288 },
      (_, i) =>
        [
          1,
          {
            k: "fact",
            kind: "work",
            label: `${label}${String(i)}`,
            source: "shift",
          },
        ] as const
    )
    expect(
      keepClockRecord({ ...plan, id: "p2", body: { ...plan.body, cells } })
    ).toBe("too-long")
  })
})
