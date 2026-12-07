/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest"

import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { cellsOf, isClockRecord, runsOf } from "@/lib/clock/record"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"

import { ONE_OF_EACH } from "./one-of-each"
import { at, facts } from "./world"

describe("CLR1: a kept plan's runs make the same day back", () => {
  for (let day = 0; day < 14; day++) {
    it(`day ${String(day)}`, () => {
      const cells = freeze(day, facts(), CLOCK_POLICY, 0).cells
      expect(cellsOf(runsOf(cells))).toEqual(cells)
    })
  }

  it("runs that don't make a day are not a plan", () => {
    expect(cellsOf([[287, null]])).toBeNull()
    const plan = ONE_OF_EACH.find((r) => r.kind === "plan")
    expect(
      isClockRecord({ ...plan, body: { ...plan?.body, cells: [[287, null]] } })
    ).toBe(false)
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
    ["a body of another kind", { kind: "skip" }],
  ])("refuses %s", (_, change) => {
    expect(isClockRecord({ ...ONE_OF_EACH[0], ...change })).toBe(false)
  })

  it("refuses a plan whose runs claim more steps than a day without building them", () => {
    const plan = ONE_OF_EACH.find((r) => r.kind === "plan")
    expect(
      isClockRecord({ ...plan, body: { ...plan?.body, cells: [[1e10, null]] } })
    ).toBe(false)
  })

  it("refuses a time not written as an ISO instant, and a day off that says more", () => {
    expect(isClockRecord({ ...ONE_OF_EACH[0], recordedAt: "Dec 7 2026" })).toBe(
      false
    )
    expect(
      isClockRecord({ ...ONE_OF_EACH[3], body: { off: true, from: 0 } })
    ).toBe(false)
  })

  it("refuses a span that ends before it starts", () => {
    expect(
      isClockRecord({
        ...ONE_OF_EACH[5],
        body: { from: at(0, 8), until: at(0, 7), predictor: "sleep" },
      })
    ).toBe(false)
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
})
