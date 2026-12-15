import { describe, expect, it } from "vitest"

import {
  agrees,
  checkInEnd,
  disagreedAt,
  liveFacts,
  liveNow,
  observed,
  spanEnd,
  vouchedUntil,
} from "@/lib/clock/observed"
import type { CheckIn, Recorded } from "@/lib/clock/types"

import { at, orderings, said, SUNDAY, world } from "./world"

const MON = 0
const session: Recorded = {
  from: at(MON, 19, 5),
  minutes: 30,
  practice: "topik",
  reached: "finished",
}

describe("CLO1: what happened at a minute follows one order, whatever order things were recorded in", () => {
  // Family: every ordering in which a recorded session, a span said later and a
  // live check-in, all covering 19:10, reach the record.
  const live = said({ from: at(MON, 19), kind: "rest" })
  const recalled = said({
    from: at(MON, 19),
    until: at(MON, 20),
    kind: "leisure",
    recordedAt: at(MON, 21),
  })
  for (const order of orderings([0, 1, 2])) {
    it(`recorded practice, then a span said later, then a live check-in (arrival ${order.join(",")})`, () => {
      const recorded: Array<Recorded> = []
      const checkIns: Array<CheckIn> = []
      const arrive = [
        (): number => recorded.push(session),
        (): number => checkIns.push(recalled),
        (): number => checkIns.push(live),
      ]
      for (const i of order) arrive[i]?.()
      const happened = { recorded, checkIns }
      const w = world(at(MON, 22), happened)
      expect(observed(at(MON, 19, 10), w)).toEqual({
        src: "practice",
        recorded: session,
      })
      expect(observed(at(MON, 19, 40), w)).toEqual({
        src: "said",
        checkIn: recalled,
      })
    })
  }

  it("a session recorded from the same minute ends a live check-in, which does not come back after it", () => {
    const rest = said({ from: at(MON, 19, 5), kind: "rest" })
    const w = world(at(MON, 22), { checkIns: [rest], recorded: [session] })
    expect(observed(at(MON, 19, 5), w)).toEqual({
      src: "practice",
      recorded: session,
    })
    expect(observed(at(MON, 19, 40), w)).toEqual({ src: "none" })
  })

  it("a fact answers when nothing was said, and nothing is none", () => {
    const w = world(at(MON, 22))
    expect(observed(at(MON, 10), w)).toMatchObject({
      src: "fact",
      cell: { label: "Work" },
    })
    expect(observed(at(MON, 20), w)).toEqual({ src: "none" })
  })

  it("a minute not yet reached has no answer", () => {
    expect(observed(at(MON, 22), world(at(MON, 22)))).toBeNull()
  })
})

describe("CLO2: two entries made at the same instant: the one saved last wins", () => {
  it("for spans said later", () => {
    const a = said({
      from: at(MON, 18),
      until: at(MON, 19),
      kind: "other",
      recordedAt: at(MON, 21),
    })
    const b = said({
      from: at(MON, 18),
      until: at(MON, 19),
      kind: "leisure",
      note: "groceries",
      recordedAt: at(MON, 21),
    })
    for (const checkIns of orderings([a, b]))
      expect(
        observed(at(MON, 18, 30), world(at(MON, 22), { checkIns }))
      ).toEqual({ src: "said", checkIn: b })
  })
  it("for live check-ins started at the same minute", () => {
    const a = said({ from: at(MON, 18), kind: "rest" })
    const b = said({ from: at(MON, 18), kind: "leisure" })
    for (const checkIns of orderings([a, b]))
      expect(
        observed(at(MON, 18, 30), world(at(MON, 22), { checkIns }))
      ).toEqual({ src: "said", checkIn: b })
  })
})

describe("CLO3: a live check-in ends at the first of: a later check-in, a recorded session, its cap; never at a change of fact", () => {
  const rest = said({ from: at(MON, 18), kind: "rest" })
  it("its cap, four hours", () => {
    expect(spanEnd(rest, world(at(MON, 23, 59)))).toBe(at(MON, 22))
  })
  it("a later live check-in", () => {
    const next = said({ from: at(MON, 19), kind: "other" })
    const w = world(at(MON, 23), { checkIns: [rest, next] })
    expect(observed(at(MON, 18, 55), w)).toEqual({ src: "said", checkIn: rest })
    expect(observed(at(MON, 19), w)).toEqual({ src: "said", checkIn: next })
  })
  it("a recorded session, which does not resume the check-in after it", () => {
    const w = world(at(MON, 23), { checkIns: [rest], recorded: [session] })
    expect(observed(at(MON, 19), w)).toEqual({ src: "said", checkIn: rest })
    expect(observed(at(MON, 19, 40), w)).toEqual({ src: "none" })
  })
  it("a fact it runs into never ends it: what was said holds over the drive (C1769, C2132)", () => {
    const early = said({ from: at(MON, 7), kind: "rest" })
    const w = world(at(MON, 12), { checkIns: [early] })
    expect(spanEnd(early, w)).toBe(at(MON, 11))
    expect(observed(at(MON, 8, 30), w)).toEqual({ src: "said", checkIn: early })
    expect(observed(at(MON, 9), w)).toEqual({ src: "said", checkIn: early })
  })
  it("a task dialled just before the drive holds over it, between five-minute steps too", () => {
    const drive = said({
      from: at(MON, 8, 28),
      kind: "drive",
      via: "dial",
      mode: "car",
    })
    const w = world(at(MON, 8, 50), { checkIns: [drive] })
    expect(observed(at(MON, 8, 40), w)).toEqual({ src: "said", checkIn: drive })
    expect(liveNow(w)).toEqual({ src: "said", checkIn: drive })
  })
  it("sleep runs the sleep cap: shorter before a work day than before a day off", () => {
    const beforeWork = said({ from: at(SUNDAY, 23), kind: "sleep" })
    const beforeOff = said({ from: at(4, 23), kind: "sleep" })
    expect(
      spanEnd(beforeWork, world(at(SUNDAY + 1, 12))) - beforeWork.from
    ).toBe(360)
    expect(spanEnd(beforeOff, world(at(5, 12))) - beforeOff.from).toBe(480)
  })
})

describe("CLF2: said in a fact of its own kind, a live check-in runs to the later of the fact's end and its cap (C2210); for work, only work at the job (C2396)", () => {
  const event = (
    id: string,
    kind: "appointment" | "errand",
    from: number,
    until: number
  ) => ({ id, kind, note: "", from, until }) as const

  it("work said in the shift runs to the shift's end", () => {
    const work = said({
      from: at(MON, 9, 4),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const w = world(at(MON, 18), { checkIns: [work] })
    expect(spanEnd(work, w)).toBe(at(MON, 17))
    expect(observed(at(MON, 14), w)).toEqual({ src: "said", checkIn: work })
  })
  it("work said on the drive to the shift runs to the shift's end too", () => {
    const work = said({ from: at(MON, 8, 34), kind: "work" })
    expect(spanEnd(work, world(at(MON, 18)))).toBe(at(MON, 17))
  })
  it("another fact inside the shift never cuts work short", () => {
    const work = said({ from: at(MON, 9, 4), kind: "work" })
    const w = world(
      at(MON, 18),
      { checkIns: [work] },
      {
        events: [event("e1", "appointment", at(MON, 10), at(MON, 11))],
      }
    )
    expect(spanEnd(work, w)).toBe(at(MON, 17))
    expect(observed(at(MON, 14), w)).toEqual({ src: "said", checkIn: work })
  })
  it("the drive said on the drive, which ends before its cap, still runs to its cap (C2132)", () => {
    const drive = said({
      from: at(MON, 8, 35),
      kind: "drive",
      via: "dial",
      mode: "car",
    })
    const w = world(at(MON, 12), { checkIns: [drive] })
    expect(vouchedUntil(drive, w)).toBe(at(MON, 9))
    expect(spanEnd(drive, w)).toBe(at(MON, 12, 35))
  })
  it("an appointment is vouched to its own end, never the next one's", () => {
    const SAT = MON + 5
    const w = world(
      at(SAT, 18),
      {},
      {
        events: [
          event("a", "appointment", at(SAT, 10), at(SAT, 13)),
          event("b", "errand", at(SAT, 13), at(SAT, 16)),
        ],
      }
    )
    const visit = said({ from: at(SAT, 10, 30), kind: "appointment" })
    expect(vouchedUntil(visit, w)).toBe(at(SAT, 13))
    expect(spanEnd(visit, w)).toBe(at(SAT, 14, 30))
    // An errand is drawn as an appointment, and vouches the same way.
    const errand = said({ from: at(SAT, 13, 30), kind: "appointment" })
    expect(vouchedUntil(errand, w)).toBe(at(SAT, 16))
  })
  it("leisure during a game is vouched to the game's end", () => {
    const watching = said({ from: at(SUNDAY, 13, 30), kind: "leisure" })
    expect(vouchedUntil(watching, world(at(SUNDAY, 20)))).toBe(
      at(SUNDAY, 13, 25) + 210
    )
  })
  it("what no fact vouches for keeps its cap", () => {
    const rest = said({ from: at(MON, 9, 10), kind: "leisure" })
    expect(spanEnd(rest, world(at(MON, 18)))).toBe(at(MON, 13, 10))
  })
  it("my projects is work, but no shift vouches for it or agrees with it (C2396)", () => {
    const projects = said({
      from: at(MON, 7),
      kind: "work",
      via: "dial",
      mode: "home/projects",
    })
    const w = world(at(MON, 18))
    expect(vouchedUntil({ ...projects, from: at(MON, 8, 34) }, w)).toBeNull()
    expect(disagreedAt(projects, at(MON, 11), w, liveFacts(w))).toBe(
      at(MON, 8, 30)
    )
    const shift = observed(at(MON, 10), w)
    if (shift?.src !== "fact") throw new Error("the shift")
    expect(agrees(projects, at(MON, 10), shift.cell, w)).toBe(false)
  })
})

describe("CLO4: Now is never a span said afterwards", () => {
  it("a gap filled up to now leaves Now as it was", () => {
    const filled = said({
      from: at(MON, 19),
      until: at(MON, 20),
      kind: "unknown",
      recordedAt: at(MON, 20),
    })
    expect(liveNow(world(at(MON, 20), { checkIns: [filled] }))).toEqual({
      src: "none",
    })
  })
  it("a session still being recorded, reported up to now, is Now", () => {
    const running = {
      from: at(MON, 19, 30),
      minutes: 10,
      practice: "topik" as const,
      reached: "stayed" as const,
      running: true as const,
    }
    expect(liveNow(world(at(MON, 19, 40), { recorded: [running] }))).toEqual({
      src: "practice",
      recorded: running,
    })
  })
  it("a sitting home recorded, already left, is not Now though it covers this minute", () => {
    // As recordedOf makes it: 19:30 through 19:40, the minute it was left.
    const left: Recorded = {
      from: at(MON, 19, 30),
      minutes: 11,
      practice: "topik",
      reached: "exercised",
    }
    const now = at(MON, 19, 40)
    expect(liveNow(world(now, { recorded: [left] }))).toEqual({ src: "none" })
    // A live check-in said as it was left shows instead.
    const commute = said({ from: now, kind: "drive" })
    expect(
      liveNow(world(now, { recorded: [left], checkIns: [commute] }))
    ).toMatchObject({ src: "said", checkIn: commute })
    // Before now it still covers the minutes it ran.
    expect(observed(at(MON, 19, 39), world(now, { recorded: [left] }))).toEqual(
      { src: "practice", recorded: left }
    )
  })
  it("a session that finished at this minute is not Now", () => {
    const done = {
      from: at(MON, 19, 30),
      minutes: 10,
      practice: "topik" as const,
      reached: "finished" as const,
    }
    expect(liveNow(world(at(MON, 19, 40), { recorded: [done] }))).toEqual({
      src: "none",
    })
  })
  it("a check-in tapped at this minute is Now at once", () => {
    const rest = said({ from: at(MON, 20), kind: "rest" })
    expect(liveNow(world(at(MON, 20), { checkIns: [rest] }))).toEqual({
      src: "said",
      checkIn: rest,
    })
  })
  it("a live check-in, or a session being recorded, is Now", () => {
    const rest = said({ from: at(MON, 19, 30), kind: "rest" })
    expect(liveNow(world(at(MON, 20), { checkIns: [rest] }))).toEqual({
      src: "said",
      checkIn: rest,
    })
    const recording: Recorded = { ...session, reached: "stayed", running: true }
    expect(liveNow(world(at(MON, 19, 20), { recorded: [recording] }))).toEqual({
      src: "practice",
      recorded: recording,
    })
    // One already over is no longer Now, though it covers this minute.
    expect(liveNow(world(at(MON, 19, 20), { recorded: [session] }))).toEqual({
      src: "none",
    })
  })
})

describe("a live end is kept per world, never shared with another", () => {
  it("reads the same end twice in one world, and a world with a later start ends it there", () => {
    const rest = said({ kind: "rest", from: at(SUNDAY, 8) })
    const w = world(at(SUNDAY, 20), { checkIns: [rest] })
    const own = checkInEnd(rest, w)
    expect(checkInEnd(rest, w)).toBe(own)
    // A preview builds a new world over the same check-in: its end is its own.
    const after = world(at(SUNDAY, 20), {
      checkIns: [rest, said({ kind: "leisure", from: at(SUNDAY, 9) })],
    })
    expect(checkInEnd(rest, after)).toBe(at(SUNDAY, 9))
    expect(own).not.toBe(at(SUNDAY, 9))
    expect(checkInEnd(rest, w)).toBe(own)
  })
})
