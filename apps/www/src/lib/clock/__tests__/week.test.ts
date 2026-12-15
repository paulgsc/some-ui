import { describe, expect, it } from "vitest"

import { blocksOf } from "@/lib/clock/blocks"
import { plannedIn } from "@/lib/clock/correct"
import { dayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { Happened, Minute } from "@/lib/clock/types"
import { DAY, weekday } from "@/lib/clock/types"
import type { Hour } from "@/lib/clock/week"
import { weekOf, weekStart } from "@/lib/clock/week"

import { at, facts, said, world } from "./world"

const WED = 2
const NOW = at(WED, 12, 20)

/** What Clock knows on Wednesday at 12:20, each day's plan kept at 06:00. */
function known(happened: Partial<Happened> = {}): Known {
  const w = world(NOW, happened)
  return {
    facts: facts(),
    happened: w.happened,
    planOn: (day) =>
      day <= WED ? freeze(day, facts(), CLOCK_POLICY, at(day, 6)) : null,
    tunes: fold([]).tunes,
    answers: [],
    modes: SEED_TREE,
    unread: [],
  }
}

const hourAt = (k: Known, m: Minute): Hour => {
  const days = weekOf(weekStart(WED, 0), k, NOW, CLOCK_POLICY)
  const hour = days.flatMap((d) => d.hours).find((h) => h.from === m)
  if (hour === undefined) throw new Error("no such hour")
  return hour
}

describe("CLW1: a week is seven days from Monday, each hour what Today shows at its middle", () => {
  it("starts on Monday, a week either way", () => {
    expect(weekStart(WED, 0)).toBe(0)
    expect(weekday(weekStart(WED + 3, 0))).toBe(0)
    expect(weekStart(WED, 1)).toBe(7)
    expect(weekStart(WED, -1)).toBe(-7)
  })

  it("has 7 days of 24 hours, each the block Today draws at its half hour", () => {
    const k = known()
    const days = weekOf(0, k, NOW, CLOCK_POLICY)
    expect(days.map((d) => d.hours.length)).toEqual([
      24, 24, 24, 24, 24, 24, 24,
    ])
    for (const { day, hours } of days) {
      const blocks = blocksOf(dayView(day, k, NOW, CLOCK_POLICY))
      for (const h of hours) {
        const middle = h.from + 30
        expect(h.block).toEqual(
          blocks.find((b) => b.from <= middle && middle < b.until)
        )
      }
    }
  })

  it("marks the hour now falls in, and only it", () => {
    const now = weekOf(0, known(), NOW, CLOCK_POLICY)
      .flatMap((d) => d.hours)
      .filter((h) => h.now)
    expect(now.map((h) => h.from)).toEqual([at(WED, 12)])
  })
})

describe("CLW2: an hour is drawn by what it holds", () => {
  it("a shift is a fact; an unsaid past guess is not said; a guess ahead is a guess", () => {
    const k = known()
    expect(hourAt(k, at(WED, 10)).look).toBe("fact")
    expect(hourAt(k, at(WED, 2)).look).toBe("not-said")
    expect(hourAt(k, at(WED, 17)).look).toBe("guess")
    expect(hourAt(k, at(WED, 22)).look).toBe("free")
  })

  it("practice said is practice, with a session marked where it started", () => {
    const k = known({
      checkIns: [
        said({
          from: at(WED, 7, 10),
          until: at(WED, 7, 50),
          kind: "practice",
          practice: "topik",
        }),
      ],
    })
    expect(hourAt(k, at(WED, 7))).toMatchObject({
      look: "practice",
      session: true,
    })
    expect(hourAt(k, at(WED, 8)).session).toBe(false)
  })

  it("a practice check-in said over since is no session", () => {
    const practice = said({
      from: at(WED, 7, 10),
      until: at(WED, 7, 50),
      kind: "practice",
      practice: "topik",
      recordedAt: at(WED, 8),
    })
    const over = said({
      from: at(WED, 7),
      until: at(WED, 8),
      kind: "rest",
      recordedAt: at(WED, 9),
    })
    const k = known({ checkIns: [practice, over] })
    expect(hourAt(k, at(WED, 7))).toMatchObject({
      look: "said",
      session: false,
    })
  })

  it("planned practice ahead is planned, and skipped once skipped", () => {
    const k = known()
    const planned = weekOf(0, k, NOW, CLOCK_POLICY)
      .flatMap((d) => d.hours)
      .find((h) => h.from > NOW && h.look === "planned")
    if (planned === undefined) throw new Error("nothing planned ahead")
    const day = Math.floor(planned.from / DAY)
    const practice = plannedIn(
      { from: planned.from, until: planned.from + 60 },
      day,
      freeze(day, facts(), CLOCK_POLICY, at(day, 6)).cells
    )?.practice
    if (practice === undefined) throw new Error("no practice planned")
    const skipped = known({
      skips: [{ hour: planned.from, practice, why: "" }],
    })
    expect(hourAt(skipped, planned.from).look).toBe("skipped")
  })
})
