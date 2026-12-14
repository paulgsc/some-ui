import { describe, expect, it } from "vitest"

import { alarmOn, alarmReadings } from "@/lib/clock/alarm"
import { fold } from "@/lib/clock/fold"
import { cellOf, plan } from "@/lib/clock/plan"
import { factsChangedSince, freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

import { at, facts } from "./world"

let n = 0
/**
 * A reading of `next` (null: none set, "off": turned off) taken at `when`
 * on `phone`, as the phone makes it (`AlarmSignal.java`).
 */
function read(
  next: Minute | null | "off",
  when: Minute,
  phone = "s21"
): ClockRecord {
  n += 1
  return {
    id: `a${String(n)}`,
    kind: "alarm",
    day: dayOf(when),
    recordedAt: new Date(when * 60_000).toISOString(),
    body: {
      ...(next === null ? {} : next === "off" ? { off: true } : { next }),
      phone,
      recordedAt: when,
      seq: n,
    },
  }
}

describe("an alarm reading as kept", () => {
  it("is a record the phone and home hold with none set, or turned off", () => {
    expect(isClockRecord(read(null, at(0, 23)))).toBe(true)
    expect(isClockRecord(read("off", at(0, 23)))).toBe(true)
  })

  it.each<[string, Record<string, unknown>]>([
    ["off as anything but true", { off: false }],
    ["off with an alarm", { off: true }],
    ["no phone", { phone: undefined }],
    ["a phone id past 64 units", { phone: "p".repeat(65) }],
  ])("is refused with %s", (_, over) => {
    const r = read(at(1, 6), at(0, 22))
    expect(isClockRecord({ ...r, body: { ...r.body, ...over } })).toBe(false)
  })

  it("is refused with an alarm already rung when it was read", () => {
    expect(isClockRecord(read(at(1, 6), at(1, 7)))).toBe(false)
  })

  it("is refused with a next of null: absent, never null", () => {
    const r = read(at(1, 6), at(0, 22))
    expect(isClockRecord({ ...r, body: { ...r.body, next: null } })).toBe(false)
  })
})

describe("the alarm of a day", () => {
  it("is the alarm set for it", () => {
    const rs = alarmReadings([read(at(1, 6, 30), at(0, 22))])
    expect(alarmOn(rs, 1)).toBe(at(1, 6, 30))
    expect(alarmOn(rs, 0)).toBeNull()
    expect(alarmOn(rs, 2)).toBeNull()
  })

  it("stays the morning's plan once it rang, whatever the phone reads next", () => {
    const rs = alarmReadings([
      read(at(1, 6, 30), at(0, 22)),
      read(at(2, 6, 30), at(1, 6, 31)),
      read(null, at(1, 20)),
    ])
    expect(alarmOn(rs, 1)).toBe(at(1, 6, 30))
    // Tomorrow's was cancelled before it rang.
    expect(alarmOn(rs, 2)).toBeNull()
  })

  it("is the one it was moved to before it rang", () => {
    const rs = alarmReadings([
      read(at(1, 6), at(0, 21)),
      read(at(1, 7), at(0, 22)),
    ])
    expect(alarmOn(rs, 1)).toBe(at(1, 7))
  })

  it("is none once the phone's alarm was turned off before it rang", () => {
    const rs = alarmReadings([
      read(at(1, 6), at(0, 21)),
      read("off", at(0, 22)),
    ])
    expect(alarmOn(rs, 1)).toBeNull()
  })

  it("is never overruled by another phone with no alarm set", () => {
    const rs = alarmReadings([
      read(at(1, 6), at(0, 21), "s21"),
      read(null, at(0, 22), "s26"),
      read("off", at(0, 23), "s26"),
    ])
    expect(alarmOn(rs, 1)).toBe(at(1, 6))
  })

  it("is the earliest when two phones each set one", () => {
    const rs = alarmReadings([
      read(at(1, 7), at(0, 21), "s21"),
      read(at(1, 6), at(0, 22), "s26"),
      read(at(1, 9), at(1, 8), "s26"),
    ])
    expect(alarmOn(rs, 1)).toBe(at(1, 6))
  })

  it("stays the first that rang when a later one the same day is next", () => {
    const rs = alarmReadings([
      read(at(1, 6), at(0, 22)),
      read(at(1, 9), at(1, 6)),
    ])
    expect(alarmOn(rs, 1)).toBe(at(1, 6))
  })

  it("is none when it was cancelled before it rang", () => {
    const rs = alarmReadings([read(at(1, 6), at(0, 21)), read(null, at(0, 22))])
    expect(alarmOn(rs, 1)).toBeNull()
  })

  it("is read from home's copies too, this phone's own counted once", () => {
    const own = read(at(1, 6), at(0, 21))
    const other = read(at(1, 5, 45), at(0, 22))
    const known = fold([own], [], [], [own, other])
    expect(known.facts.alarmOn(1)).toBe(at(1, 5, 45))
    expect(fold([own]).facts.alarmOn(1)).toBe(at(1, 6))
  })
})

describe("the plan of a day with an alarm", () => {
  const withAlarm = facts({ alarmOn: (d) => (d === 1 ? at(1, 5) : null) })

  it("wakes at the alarm, a fact, and sleeps the night before it", () => {
    const p = plan(1, withAlarm, CLOCK_POLICY)
    expect(cellOf(p, at(1, 5))).toMatchObject({
      k: "fact",
      source: "alarm",
    })
    expect(cellOf(p, at(1, 4, 55))).toMatchObject({ k: "guess", kind: "sleep" })
    expect(cellOf(p, at(1, 5, 10))).toMatchObject({
      k: "guess",
      label: "Getting ready",
    })
  })

  it("offers tonight's re-plan when tomorrow's alarm arrives, at the bedtime it sets", () => {
    const tomorrow = facts({ alarmOn: (d) => (d === 2 ? at(2, 5) : null) })
    const kept = freeze(1, facts(), CLOCK_POLICY, at(1, 6))
    expect(factsChangedSince(kept, tomorrow, CLOCK_POLICY, at(1, 20))).toBe(
      true
    )
    const bed = at(2, 5) - CLOCK_POLICY.sleep.workdayMinutes
    expect(cellOf(plan(1, tomorrow, CLOCK_POLICY), bed)).toMatchObject({
      k: "fact",
      kind: "sleep",
      source: "alarm",
    })
  })

  it("offers a re-plan when an alarm arrives after the day was planned", () => {
    const kept = freeze(1, facts(), CLOCK_POLICY, at(0, 20))
    expect(factsChangedSince(kept, withAlarm, CLOCK_POLICY, at(0, 21))).toBe(
      true
    )
    expect(factsChangedSince(kept, facts(), CLOCK_POLICY, at(0, 21))).toBe(
      false
    )
  })
})
