import { describe, expect, it } from "vitest"

import type { Stamp } from "@/lib/clock/day"
import type { EventDraft } from "@/lib/clock/facts"
import {
  effectsOf,
  eventRecord,
  eventsAhead,
  gamesAhead,
  removalRecord,
  restoreRecord,
  shiftRecord,
} from "@/lib/clock/facts"
import { fold } from "@/lib/clock/fold"
import { plan } from "@/lib/clock/plan"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import type { Game, Minute, Shift } from "@/lib/clock/types"

import { at, facts } from "./world"

let n = 0
const stamp = (): Stamp => ({
  id: `f${String(++n)}`,
  at: new Date(Date.UTC(2026, 11, 7, 0, 0, n)).toISOString(),
  now: at(0, 9),
})

const MON = 0
const TUE = 1
const SAT = 5

describe("CLF1: a day's shift is the newest the owner gave, or none once marked off (CLK12)", () => {
  it("gives a shift, marks a day off, and the newest holds whatever order it is read in", () => {
    const given = shiftRecord(
      SAT,
      { k: "shift", span: { from: at(SAT, 10), until: at(SAT, 16) } },
      stamp()
    )
    const off = shiftRecord(SAT, { k: "off" }, stamp())
    expect([given, off].every(isClockRecord)).toBe(true)
    expect(fold([given]).facts.shiftOn(SAT)).toEqual({
      from: at(SAT, 10),
      until: at(SAT, 16),
      source: "corrected",
    })
    expect(fold([given, off]).facts.shiftOn(SAT)).toBeNull()
    expect(fold([off, given]).facts.shiftOn(SAT)).toBeNull()
  })

  it("moves a shift to another day: one day off, the other given", () => {
    const records: Array<ClockRecord> = [
      shiftRecord(
        MON,
        { k: "shift", span: { from: at(MON, 9), until: at(MON, 17) } },
        stamp()
      ),
      shiftRecord(MON, { k: "off" }, stamp()),
      shiftRecord(
        TUE,
        { k: "shift", span: { from: at(TUE, 9), until: at(TUE, 17) } },
        stamp()
      ),
    ]
    const known = fold(records)
    expect(known.facts.shiftOn(MON)).toBeNull()
    expect(known.facts.shiftOn(TUE)).toMatchObject({ from: at(TUE, 9) })
  })

  it("an overnight shift that starts the afternoon before is kept and planned on both days (CLK13)", () => {
    const start = at(TUE, 0) - 8 * 60
    const known = fold([
      shiftRecord(
        TUE,
        { k: "shift", span: { from: start, until: at(TUE, 4) } },
        stamp()
      ),
    ])
    const cell = (m: Minute): string | undefined => {
      const day = Math.floor(m / 1440)
      const c = plan(day, known.facts, CLOCK_POLICY)[Math.floor((m % 1440) / 5)]
      return c?.k === "fact" ? c.label : undefined
    }
    expect(cell(start)).toBe("Work")
    expect(cell(at(TUE, 3))).toBe("Work")
  })
})

describe("CLF2: an appointment or errand holds until the owner removes it (C1757)", () => {
  const draft: EventDraft = {
    kind: "appointment",
    note: "  Dentist ",
    from: at(TUE, 14),
    until: at(TUE, 15),
  }

  it("is added under its own id, then removed by a newer record of that id", () => {
    const added = eventRecord(draft, stamp())
    const event = fold([added]).facts.events.at(0)
    expect(event).toEqual({
      id: added.id,
      kind: "appointment",
      from: at(TUE, 14),
      until: at(TUE, 15),
      note: "Dentist",
    })
    if (event === undefined) throw new Error("not added")
    const removed = removalRecord(event, stamp())
    expect([added, removed].every(isClockRecord)).toBe(true)
    expect(removed.body).toMatchObject({ id: added.id, removed: true })
    expect(fold([added, removed]).facts.events).toEqual([])
    expect(fold([removed, added]).facts.events).toEqual([])
    const back = restoreRecord(event, stamp())
    expect(isClockRecord(back)).toBe(true)
    expect(fold([added, removed, back]).facts.events).toEqual([event])
  })
})

describe("CLF3: adding an event says what it does to its day", () => {
  const on = (over: Partial<EventDraft>): ReturnType<typeof effectsOf> =>
    effectsOf(
      {
        kind: "appointment",
        note: "Haircut",
        from: at(TUE, 14),
        until: at(TUE, 15),
        ...over,
      },
      facts(),
      CLOCK_POLICY
    )

  it("in the shift, work stops and picks up again; the hours around are guessed taken", () => {
    expect(on({})).toEqual([
      { k: "work-stops", at: at(TUE, 14), resumes: at(TUE, 15) },
      { k: "around", before: 120, after: 120 },
    ])
  })
  it("past the shift's end, work stops and doesn't pick up", () => {
    expect(on({ until: at(TUE, 18) })[0]).toEqual({
      k: "work-stops",
      at: at(TUE, 14),
      resumes: null,
    })
  })
  it("over the shift's start, work starts after it", () => {
    expect(on({ from: at(TUE, 8), until: at(TUE, 10) })[0]).toEqual({
      k: "work-after",
      at: at(TUE, 10),
    })
  })
  it("a dentist takes the whole day; an errand only its own time", () => {
    expect(
      on({ note: "dentist", from: at(SAT, 9), until: at(SAT, 10) })
    ).toEqual([
      {
        k: "whole-day",
        span: { from: at(SAT, 8), until: at(SAT, 22) },
      },
    ])
    expect(
      on({ kind: "errand", from: at(SAT, 9), until: at(SAT, 10) })
    ).toEqual([{ k: "errand" }])
  })
  it("covering the whole shift, it says no work is counted that day", () => {
    expect(on({ from: at(TUE, 8), until: at(TUE, 18) })[0]).toEqual({
      k: "covers-shift",
    })
  })
  it("meets an overnight shift filed under the day either side", () => {
    const overnight = {
      ...facts(),
      shiftOn: (day: number): Shift | null =>
        day === TUE
          ? {
              from: at(TUE, 0) - 8 * 60,
              until: at(TUE, 4),
              source: "corrected" as const,
            }
          : null,
    }
    // Monday 18:00, inside Tuesday's shift that began Monday 16:00.
    expect(
      effectsOf(
        { kind: "errand", note: "", from: at(MON, 18), until: at(MON, 19) },
        overnight,
        CLOCK_POLICY
      )[0]
    ).toEqual({ k: "work-stops", at: at(MON, 18), resumes: at(MON, 19) })
  })
  it("an end not after the start says only that", () => {
    expect(on({ until: at(TUE, 14) })).toEqual([{ k: "empty" }])
  })
})

describe("CLF4: Facts lists what's ahead, soonest first", () => {
  it("events from yesterday on, games not yet over", () => {
    const e = (id: string, day: number): EventDraft & { id: string } => ({
      id,
      kind: "errand",
      note: id,
      from: at(day, 10),
      until: at(day, 11),
    })
    expect(
      eventsAhead([e("c", 4), e("old", 0), e("a", 1), e("b", 2)], 2).map(
        (x) => x.id
      )
    ).toEqual(["a", "b", "c"])
    const g = (id: string, kickoff: Minute): Game => ({
      id,
      label: id,
      kickoff,
      minutes: 210,
    })
    expect(
      gamesAhead(
        [g("later", at(6, 13)), g("over", at(0, 9)), g("on", at(2, 10))],
        at(2, 12)
      ).map((x) => x.id)
    ).toEqual(["on", "later"])
  })
})
