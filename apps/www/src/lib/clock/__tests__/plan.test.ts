import { describe, expect, it } from "vitest"

import { cellOf, plan } from "@/lib/clock/plan"
import { factsChangedSince, freeze, replan } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { Cell } from "@/lib/clock/types"
import { STEP } from "@/lib/clock/types"

import { at, facts, SUNDAY } from "./world"

const label = (c: Cell): string =>
  c === null
    ? "free"
    : c.k === "planned"
      ? `planned:${c.practice}`
      : `${c.k}:${c.label}`

describe("CLO9: practice is planned only into whole free hours, at most the dose a day", () => {
  for (let day = 0; day < 14; day++) {
    it(`day ${day}`, () => {
      const p = plan(day, facts(), CLOCK_POLICY)
      const perHour = 60 / STEP
      const hours = new Set<number>()
      p.forEach((c, i) => {
        if (c?.k === "planned") hours.add(Math.floor(i / perHour))
      })
      expect(hours.size).toBeLessThanOrEqual(CLOCK_POLICY.dose.perDay)
      for (const h of hours) {
        const hour = p.slice(h * perHour, (h + 1) * perHour)
        expect(hour.every((c) => c?.k === "planned")).toBe(true)
        expect(h).toBeGreaterThanOrEqual(CLOCK_POLICY.dose.firstHour)
      }
    })
  }

  it("lays out a work day: sleep, getting ready, the drive, work, winding down", () => {
    const p = plan(0, facts(), CLOCK_POLICY)
    expect(label(cellOf(p, at(0, 3)))).toBe("guess:Sleep")
    expect(label(cellOf(p, at(0, 7, 30)))).toBe("guess:Getting ready")
    expect(label(cellOf(p, at(0, 8, 30)))).toBe("fact:Drive")
    expect(label(cellOf(p, at(0, 12)))).toBe("fact:Work")
    expect(label(cellOf(p, at(0, 17, 30)))).toBe("guess:Winding down")
  })

  it("carries a shift past midnight into the next day", () => {
    const night = facts({
      shiftOn: (d) =>
        d === 0
          ? { from: at(0, 22), until: at(1, 6), source: "timesheet" }
          : null,
    })
    expect(label(cellOf(plan(1, night, CLOCK_POLICY), at(1, 3)))).toBe(
      "fact:Work"
    )
    expect(label(cellOf(plan(1, night, CLOCK_POLICY), at(1, 6, 10)))).toBe(
      "fact:Drive"
    )
  })

  it("puts the drive before a shift starting just after midnight on the day before", () => {
    const early = facts({
      shiftOn: (d) =>
        d === 1
          ? { from: at(1, 0, 15), until: at(1, 8), source: "timesheet" }
          : null,
    })
    expect(label(cellOf(plan(0, early, CLOCK_POLICY), at(0, 23, 50)))).toBe(
      "fact:Drive"
    )
  })

  it("puts the game as a fact and the hours around it as a guess", () => {
    const p = plan(SUNDAY, facts(), CLOCK_POLICY)
    expect(label(cellOf(p, at(SUNDAY, 14)))).toBe("fact:Niners game")
    expect(label(cellOf(p, at(SUNDAY, 12)))).toBe("guess:Game day")
    expect(label(cellOf(p, at(SUNDAY, 18, 30)))).toBe("guess:Game day")
  })

  it.each([
    ["a note of 60 characters whole", "x".repeat(60), "x".repeat(60)],
    ["a longer one cut to 60 with …", "x".repeat(61), `${"x".repeat(59)}…`],
    ["never half an emoji", `${"a".repeat(58)}😀😀😀`, `${"a".repeat(58)}😀…`],
  ])("a label carries %s", (_, note, shown) => {
    const event = {
      id: "e",
      from: at(5, 14),
      until: at(5, 15),
      kind: "appointment" as const,
      note,
    }
    const p = plan(5, facts({ events: [event] }), CLOCK_POLICY)
    expect(label(cellOf(p, at(5, 14)))).toBe(`fact:${shown}`)
  })

  it("takes the whole day around a dentist, and nothing around an errand", () => {
    const dentist = {
      id: "e",
      from: at(5, 14),
      until: at(5, 15),
      kind: "appointment" as const,
      note: "Dentist",
    }
    const errand = { ...dentist, kind: "errand" as const, note: "Groceries" }
    expect(
      label(
        cellOf(plan(5, facts({ events: [dentist] }), CLOCK_POLICY), at(5, 20))
      )
    ).toBe("guess:Around Dentist")
    expect(
      label(
        cellOf(plan(5, facts({ events: [errand] }), CLOCK_POLICY), at(5, 16))
      )
    ).not.toBe("guess:Around Groceries")
  })
})

describe("CLO5: the kept plan changes only by a re-plan, and only from then on", () => {
  const kept = freeze(0, facts(), CLOCK_POLICY, at(0, 6))
  const corrected = facts({
    shiftOn: (d) =>
      d === 0
        ? { from: at(0, 9), until: at(0, 15), source: "corrected" }
        : facts().shiftOn(d),
  })
  const fresh = plan(0, corrected, CLOCK_POLICY)
  for (const [hh, mm] of [
    [7, 0],
    [12, 0],
    [16, 0],
    [17, 25],
    [17, 30],
    [20, 0],
  ] as const) {
    it(`a shift corrected to end 15:00, re-planned at ${hh}:${String(mm).padStart(2, "0")}`, () => {
      const now = at(0, hh, mm)
      const v2 = replan(kept, corrected, CLOCK_POLICY, now)
      expect(v2.v).toBe(2)
      expect(cellOf(v2.cells, now - STEP)).toEqual(
        cellOf(kept.cells, now - STEP)
      )
      const hours = new Set<number>()
      for (let m = 0; m < at(1, 0); m += STEP) {
        const c = cellOf(v2.cells, m)
        if (c?.k === "planned") hours.add(Math.floor(m / 60))
        const f = cellOf(fresh, m)
        if (m >= now && c?.k !== "planned" && f?.k !== "planned")
          expect(c).toEqual(f)
        if (
          m >= now &&
          c?.k === "planned" &&
          cellOf(kept.cells, now - STEP)?.k !== "planned"
        )
          expect(m).toBeGreaterThanOrEqual(Math.ceil(now / 60) * 60)
      }
      expect(hours.size).toBeLessThanOrEqual(CLOCK_POLICY.dose.perDay)
      expect(factsChangedSince(kept, corrected, CLOCK_POLICY, now)).toBe(
        now < at(0, 17, 30)
      )
    })
  }

  it("a re-plan keeps the day's dose, counting hours already planned before it", () => {
    const sat = 5
    const off = freeze(sat, facts(), CLOCK_POLICY, at(sat, 6))
    const shifted = facts({
      shiftOn: (d) =>
        d === sat
          ? { from: at(sat, 12), until: at(sat, 17), source: "corrected" }
          : facts().shiftOn(d),
    })
    const v2 = replan(off, shifted, CLOCK_POLICY, at(sat, 12))
    const hours = new Set<number>()
    v2.cells.forEach((c, i) => {
      if (c?.k === "planned") hours.add(Math.floor((i * STEP) / 60))
    })
    expect(hours.size).toBeLessThanOrEqual(CLOCK_POLICY.dose.perDay)
  })

  it("a re-plan keeps an hour already under way whole, and plans the rest of the day after now", () => {
    const sat = 5
    const off = freeze(sat, facts(), CLOCK_POLICY, at(sat, 6))
    expect(cellOf(off.cells, at(sat, 9))).toEqual({
      k: "planned",
      practice: expect.any(String),
    })
    const shifted = facts({
      shiftOn: (d) =>
        d === sat
          ? { from: at(sat, 11), until: at(sat, 17), source: "corrected" }
          : facts().shiftOn(d),
    })
    const v2 = replan(off, shifted, CLOCK_POLICY, at(sat, 9, 30))
    const plannedHours = new Set<number>()
    v2.cells.forEach((c, i) => {
      if (c?.k === "planned") plannedHours.add(Math.floor((i * STEP) / 60))
    })
    expect([...plannedHours].sort((a, b) => a - b)).toEqual([9, 19])
    expect(cellOf(v2.cells, at(sat, 9, 45))).toEqual(
      cellOf(off.cells, at(sat, 9, 45))
    )
  })

  it("nothing changes when the facts didn't", () => {
    expect(factsChangedSince(kept, facts(), CLOCK_POLICY, at(0, 12))).toBe(
      false
    )
  })
})
