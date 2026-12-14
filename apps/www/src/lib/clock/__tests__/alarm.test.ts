import { describe, expect, it } from "vitest"

import type { AlarmRead } from "@/lib/clock/alarm"
import {
  alarmOn,
  alarmReadings,
  alarmRecord,
  newestAlarm,
  owedAlarm,
} from "@/lib/clock/alarm"
import { fold } from "@/lib/clock/fold"
import { cellOf, plan } from "@/lib/clock/plan"
import { factsChangedSince, freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import type { Minute } from "@/lib/clock/types"

import { at, facts } from "./world"

let n = 0
/** A reading of `next` taken at `when`. */
function read(
  next: Minute | null,
  when: Minute,
  id = `a${String(++n)}`
): ClockRecord {
  return alarmRecord({ next }, n, {
    id,
    at: new Date(when * 60_000).toISOString(),
    now: when,
  })
}

describe("an alarm reading as kept", () => {
  it("is a record the phone and home hold, with no next when none is set", () => {
    const set = read(at(1, 6, 30), at(0, 22))
    const none = read(null, at(0, 23))
    expect(isClockRecord(set)).toBe(true)
    expect(isClockRecord(none)).toBe(true)
    expect(set.day).toBe(1)
    expect(none.day).toBe(0)
    expect("next" in none.body).toBe(false)
  })

  it("is refused with an alarm already rung when it was read", () => {
    const r = read(at(1, 6), at(1, 7))
    expect(isClockRecord(r)).toBe(false)
  })

  it("is owed only when the reading changes", () => {
    const six: AlarmRead = { next: at(1, 6) }
    expect(owedAlarm(undefined, six)).toBe(true)
    expect(owedAlarm(undefined, { next: null })).toBe(true)
    expect(owedAlarm(six, six)).toBe(false)
    expect(owedAlarm(six, { next: at(1, 7) })).toBe(true)
    expect(owedAlarm(six, { next: null })).toBe(true)
    expect(owedAlarm({ next: null }, { next: null })).toBe(false)
  })

  it("reads the newest kept, whatever order the records come in", () => {
    const a = read(at(1, 6), at(0, 21))
    const b = read(null, at(0, 22))
    expect(newestAlarm([b, a])).toEqual({ next: null })
    expect(newestAlarm([])).toBeUndefined()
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
