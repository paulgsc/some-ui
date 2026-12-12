import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { checkInRecord, dayView, planToKeep } from "@/lib/clock/day"
import type { Stamp } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { liveNow } from "@/lib/clock/observed"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { cellsOf, isClockRecord } from "@/lib/clock/record"
import { dateOf, timeOf, minuteOf } from "@/lib/clock/time"
import type { DayPlan } from "@/lib/clock/types"
import { weekday } from "@/lib/clock/types"

import { ONE_OF_EACH } from "./one-of-each"
import { at } from "./world"

const stamp = (now: number, id = "x"): Stamp => ({
  id,
  at: "2026-12-07T09:00:00.000Z",
  now,
})

describe("CLT1: a Clock minute is the phone's wall clock, a day always 1440 of them, even across a change of the clocks", () => {
  // A zone whose clocks change, so the days that cross a change are tested.
  const zone = process.env.TZ
  beforeAll(() => {
    process.env.TZ = "America/Los_Angeles"
  })
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it("day 0 is Monday 1 January 2024", () => {
    expect(minuteOf(new Date(2024, 0, 1, 0, 0))).toBe(0)
    expect(weekday(0)).toBe(0)
    expect(dateOf(0)).toEqual(new Date(2024, 0, 1))
  })

  // Every day from 2024 through 2030 crosses each change of the clocks.
  // Los Angeles changes its clocks at 02:00, so every day here starts at a midnight.
  it("each local midnight is a whole number of days, and 19:00 is 19:00", () => {
    // The zone took: its clocks change between January and July.
    expect(new Date(2024, 0, 1).getTimezoneOffset()).not.toBe(
      new Date(2024, 6, 1).getTimezoneOffset()
    )
    for (let day = 0; day < 7 * 366; day++) {
      const date = dateOf(day)
      expect(minuteOf(date)).toBe(day * 1440)
      const evening = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        19,
        0
      )
      expect(timeOf(minuteOf(evening))).toBe("7:00 PM")
    }
  })

  it("the hour the clocks repeat going back is the same minutes twice, as on the wall", () => {
    // 1 November 2026: 01:50 PDT, then an hour later 01:50 PST.
    const first = new Date("2026-11-01T08:50:00Z")
    const second = new Date("2026-11-01T09:50:00Z")
    expect(timeOf(minuteOf(first))).toBe("1:50 AM")
    expect(minuteOf(second)).toBe(minuteOf(first))
  })
})

describe("CLT2: what holds is the newest record of each thing; nothing is dropped", () => {
  const corrected: ClockRecord = {
    id: "w9",
    kind: "shift",
    day: 0,
    recordedAt: "2026-12-07T12:00:00.000Z",
    body: { off: true },
  }

  it("a later correction of a day's shift holds over the earlier", () => {
    expect(fold(ONE_OF_EACH).facts.shiftOn(0)).toMatchObject({
      from: at(0, 9),
    })
    expect(fold([...ONE_OF_EACH, corrected]).facts.shiftOn(0)).toBeNull()
    expect(fold([corrected, ...ONE_OF_EACH]).facts.shiftOn(0)).toBeNull()
  })

  it("keeps every check-in (a task dialled is one), skip and dropped guess, and today's plan", () => {
    const known = fold(ONE_OF_EACH)
    expect(known.happened.checkIns).toHaveLength(2)
    expect(known.happened.sensedHome).toHaveLength(1)
    expect(known.happened.skips).toHaveLength(1)
    expect(known.happened.dropped).toHaveLength(1)
    expect(known.planOn(0)?.v).toBe(1)
    expect(known.planOn(1)).toBeNull()
  })
})

describe("CLT3: today's plan is kept once, the first time Clock opens the day", () => {
  it("makes one for a day with none, and none once one is kept", () => {
    const first = planToKeep([], CLOCK_POLICY, stamp(at(2, 10)))
    expect(first).not.toBeNull()
    expect(isClockRecord(first)).toBe(true)
    if (first === null) return
    expect(first.day).toBe(2)
    expect(planToKeep([first], CLOCK_POLICY, stamp(at(2, 11)))).toBeNull()
  })

  it("shows the kept plan before today and today, and the plan Clock would make for a day ahead", () => {
    const kept = planToKeep([], CLOCK_POLICY, stamp(at(2, 10)))
    const records = kept === null ? [] : [kept]
    const known = fold(records)
    const now = at(2, 12)
    expect(dayView(1, known, now, CLOCK_POLICY)).toMatchObject({
      when: "past",
      kept: null,
      shown: null,
    })
    expect(dayView(2, known, now, CLOCK_POLICY).kept?.madeAt).toBe(at(2, 10))
    // Before today's plan is kept, Today shows the plan Clock would make now.
    const unkept = dayView(2, fold([]), now, CLOCK_POLICY)
    expect(unkept.kept).toBeNull()
    const wouldKeep = planToKeep([], CLOCK_POLICY, stamp(now))
    expect(wouldKeep?.kind === "plan" && cellsOf(wouldKeep.body.cells)).toEqual(
      unkept.shown
    )
    const ahead = dayView(3, known, now, CLOCK_POLICY)
    expect(ahead.when).toBe("future")
    expect(ahead.kept).toBeNull()
    expect(ahead.shown).toHaveLength(288)
  })
})

describe("CLT7: a plan kept late plans no practice in hours already gone", () => {
  it("kept at 21:00, its practice starts no earlier than 21:00", () => {
    const SAT = 5
    const late = freeze(SAT, fold([]).facts, CLOCK_POLICY, at(SAT, 21))
    const early = freeze(SAT, fold([]).facts, CLOCK_POLICY, at(SAT, 6))
    const plannedFrom = (cells: DayPlan): number =>
      cells.findIndex((c) => c?.k === "planned")
    expect(plannedFrom(early.cells)).toBeLessThan((21 * 60) / 5)
    // Saturday's evening is free: the dose goes at 21:00 and 22:00.
    expect(plannedFrom(late.cells)).toBe((21 * 60) / 5)
  })
})

describe("CLT4: a check-in said now is a record Clock keeps", () => {
  it("saved later in another minute with the same start, it holds Now", () => {
    const rest = checkInRecord(
      { kind: "rest", since: at(2, 18), note: "", via: "tap" },
      [],
      stamp(at(2, 18), "rest")
    )
    const sleep = checkInRecord(
      { kind: "sleep", since: at(2, 18), note: "", via: "tap" },
      [rest],
      stamp(at(2, 18, 30), "sleep")
    )
    const known = fold([rest, sleep])
    const view = dayView(2, known, at(2, 18, 40), CLOCK_POLICY)
    expect(liveNow(view.world)).toMatchObject({
      src: "said",
      checkIn: { kind: "sleep" },
    })
  })

  it("names the practice only when it is practice, leaves an empty note out, and orders two said in one minute", () => {
    const now = at(2, 19, 5)
    const a = checkInRecord(
      {
        kind: "practice",
        practice: "topik",
        since: at(2, 19),
        note: "  ",
        via: "tap",
      },
      [],
      stamp(now, "a")
    )
    const b = checkInRecord(
      { kind: "rest", since: at(2, 19, 5), note: " couch ", via: "tap" },
      [a],
      stamp(now, "b")
    )
    expect([isClockRecord(a), isClockRecord(b)]).toEqual([true, true])
    expect(a.body).toMatchObject({ practice: "topik", seq: 0 })
    expect(a.body).not.toHaveProperty("note")
    expect(b.body).toMatchObject({ note: "couch", seq: 1 })
    expect(b.body).not.toHaveProperty("practice")
  })

  it("shows every minute of a day, and the day's edges, on the 12-hour clock, never as 24-hour HH:MM (C2170)", () => {
    for (let m = 0; m <= 1440; m++)
      expect(timeOf(1440 * 3 + m)).toMatch(/^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/)
  })
})
