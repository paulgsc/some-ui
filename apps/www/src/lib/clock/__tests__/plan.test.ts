import { describe, expect, it } from "vitest"

import { cellOf, plan } from "@/lib/clock/plan"
import { factsChangedSince, freeze, replan } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { Cell } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"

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

  it("is the same plan for the same facts", () => {
    expect(plan(3, facts(), CLOCK_POLICY)).toEqual(
      plan(3, facts(), CLOCK_POLICY)
    )
  })

  it("lays out a work day: sleep, getting ready, the drive, work, winding down", () => {
    const p = plan(0, facts(), CLOCK_POLICY)
    expect(label(cellOf(p, at(0, 3)))).toBe("guess:Sleep")
    expect(label(cellOf(p, at(0, 7, 30)))).toBe("guess:Getting ready")
    expect(label(cellOf(p, at(0, 8, 30)))).toBe("fact:Drive")
    expect(label(cellOf(p, at(0, 12)))).toBe("fact:Work")
    expect(label(cellOf(p, at(0, 17, 30)))).toBe("guess:Winding down")
  })

  it("puts the game as a fact and the hours around it as a guess", () => {
    const p = plan(SUNDAY, facts(), CLOCK_POLICY)
    expect(label(cellOf(p, at(SUNDAY, 14)))).toBe("fact:Niners game")
    expect(label(cellOf(p, at(SUNDAY, 12)))).toBe("guess:Game day")
    expect(label(cellOf(p, at(SUNDAY, 18, 30)))).toBe("guess:Game day")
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
  for (const nowHour of [7, 12, 14, 16, 20]) {
    it(`a shift corrected to end 15:00, re-planned at ${nowHour}:00`, () => {
      const now = at(0, nowHour)
      const v2 = replan(kept, corrected, CLOCK_POLICY, now)
      expect(v2.v).toBe(2)
      expect(v2.madeAt).toBe(now)
      for (let m = 0; m < DAY; m += STEP) {
        const before = m < now
        if (before) expect(cellOf(v2.cells, m)).toEqual(cellOf(kept.cells, m))
      }
      expect(factsChangedSince(kept, corrected, CLOCK_POLICY, now)).toBe(
        nowHour < 17
      )
    })
  }

  it("nothing changes when the facts didn't", () => {
    expect(factsChangedSince(kept, facts(), CLOCK_POLICY, at(0, 12))).toBe(
      false
    )
  })
})
