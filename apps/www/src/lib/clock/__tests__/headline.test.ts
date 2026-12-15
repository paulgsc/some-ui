import { describe, expect, it } from "vitest"

import type { DayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { headlineOf, nudgeOf } from "@/lib/clock/headline"
import { SEED_TREE } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import { nowOf } from "@/lib/clock/now-say"
import { clockDay } from "@/lib/clock/nudge"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { CheckIn, Happened, Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import type { ClockDay } from "@/lib/study-nudge"

import { at, facts, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift. */
const WED = 2 + 7 * 4

function read(t: Minute, happened: Partial<Happened> = {}): NowRead {
  const w: World = world(t, happened)
  const day = dayOf(t)
  const view: DayView = {
    day,
    when: "today",
    kept: null,
    shown: plan(day, w.facts, w.policy),
    world: w,
  }
  return nowOf(view, null)
}

const dial = (mode: NonNullable<CheckIn["mode"]>, from: Minute): CheckIn =>
  said({ from, kind: SEED_TREE.kindOf(mode), via: "dial", mode })

describe("HL1: the foyer's headline is Now's projection", () => {
  it("a live report is what is going on, since it was reported", () => {
    const study = dial("home/study/topik", at(WED, 7))
    const r = read(at(WED, 7, 10), { checkIns: [study] })
    expect(r.holding).not.toBeNull()
    expect(headlineOf(r)).toEqual({
      k: "doing",
      what: r.holding?.label,
      since: at(WED, 7),
      source: "said",
    })
  })

  it("a session an app recorded is what is going on, as recorded", () => {
    const r = read(at(WED, 18, 20), {
      recorded: [
        {
          practice: "topik",
          from: at(WED, 18, 5),
          minutes: 15,
          reached: "stayed",
          running: true,
        },
      ],
    })
    const h = headlineOf(r)
    expect(h.k).toBe("doing")
    expect(h.k === "doing" && h.source).toBe("recorded")
    expect(h.k === "doing" && h.since).toBe(at(WED, 18, 5))
  })

  it("with nothing reported, Clock's proposal stays a guess", () => {
    const r = read(at(WED, 20))
    expect(r.holding).toBeNull()
    expect(headlineOf(r)).toEqual({ k: "guess", task: r.proposal.task })
  })

  it("a stale report is never drawn as going on: Clock's next guess is", () => {
    const bed = dial("home/wake/in-bed", at(WED, 6))
    const r = read(at(WED, 8, 30), { checkIns: [bed] })
    expect(r.reported?.stale).toBe(true)
    expect(headlineOf(r).k).toBe("guess")
  })

  it("with nothing to propose, the last report stands, or nothing does", () => {
    const base = read(at(WED, 20))
    const none: NowRead = {
      ...base,
      holding: null,
      proposal: { ...base.proposal, basis: { k: "none" } },
    }
    expect(headlineOf({ ...none, reported: null })).toEqual({ k: "nothing" })
    const last = said({ from: at(WED, 19), kind: "leisure" })
    const reported = {
      checkIn: last,
      task: null,
      from: last.from,
      expectedEnd: null,
      boundary: null,
      stale: true,
      live: false,
    }
    expect(headlineOf({ ...none, reported })).toEqual({
      k: "last",
      checkIn: last,
    })
  })
})

describe("HL2: the nudge is the reminder's day", () => {
  const MON = 0
  const known: Known = { ...fold([]), facts: facts(), planOn: () => null }
  const first = (): ClockDay["planned"][number] => {
    const p = clockDay(known, at(MON, 0), CLOCK_POLICY).planned.at(0)
    if (p === undefined) throw new Error("nothing planned")
    return p
  }

  it("a planned practice under way and not done is nudged now", () => {
    const p = first()
    const start = minuteOf(p.at)
    const n = nudgeOf(clockDay(known, start + 10, CLOCK_POLICY), start + 10)
    expect(n).toEqual({ practice: p.practice, now: true, at: start })
  })

  it("before it, the next one today is nudged with its time", () => {
    const p = first()
    const before = minuteOf(p.at) - 60
    const n = nudgeOf(clockDay(known, before, CLOCK_POLICY), before)
    expect(n).toEqual({
      practice: p.practice,
      now: false,
      at: minuteOf(p.at),
    })
  })

  it("a practice done, or none left today, nudges nothing", () => {
    const at0 = instantOf(at(MON, 10))
    const day: ClockDay = {
      planned: [{ at: at0, practice: "topik", done: true }],
      asleep: [],
    }
    expect(nudgeOf(day, at(MON, 10, 5))).toBeNull()
    expect(nudgeOf(day, at(MON, 9))).toBeNull()
    const tomorrow: ClockDay = {
      planned: [
        { at: instantOf(at(MON + 1, 10)), practice: "topik", done: false },
      ],
      asleep: [],
    }
    expect(nudgeOf(tomorrow, at(MON, 22))).toBeNull()
    expect(nudgeOf({ planned: [], asleep: [] }, at(MON, 9))).toBeNull()
  })
})
