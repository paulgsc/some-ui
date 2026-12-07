import { describe, expect, it } from "vitest"

import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { around, gaps, heldUp } from "@/lib/clock/reckon"
import type { Happened } from "@/lib/clock/types"

import { at, facts, said, world } from "./world"

const MON = 0
const kept = freeze(MON, facts(), CLOCK_POLICY, at(MON, 6))

describe("CLO6: how the plan held up splits the day so far, and compares only what was said or practiced", () => {
  const cases: Record<string, Partial<Happened>> = {
    "nothing said": {},
    "sleep said as guessed, work a fact": {
      checkIns: [
        said({ from: at(MON, 1, 30), until: at(MON, 7, 30), kind: "sleep" }),
      ],
    },
    "practice skipped, an hour not remembered, rest instead of winding down": {
      checkIns: [
        said({ from: at(MON, 0), until: at(MON, 1), kind: "unknown" }),
        said({ from: at(MON, 17, 30), until: at(MON, 18, 30), kind: "rest" }),
      ],
      skips: [{ hour: at(MON, 19), practice: "topik", why: "Too tired" }],
    },
  }
  for (const [name, happened] of Object.entries(cases)) {
    it(name, () => {
      const w = world(at(MON, 20), happened)
      const h = heldUp(kept, w)
      const skippedMinutes = (happened.skips?.length ?? 0) * 60
      expect(
        h.asPlanned +
          h.different +
          h.notSaid +
          h.dontRemember +
          h.unguessed +
          h.facts +
          skippedMinutes
      ).toBe(20 * 60)
    })
  }

  it("a fact is never counted as planned or different", () => {
    const h = heldUp(kept, world(at(MON, 20)))
    expect(h.asPlanned).toBe(0)
    expect(h.different).toBe(0)
    expect(h.facts).toBe(9 * 60)
  })

  it("names the hours that went differently", () => {
    const rest = said({
      from: at(MON, 17, 30),
      until: at(MON, 18, 30),
      kind: "rest",
    })
    const h = heldUp(kept, world(at(MON, 20), { checkIns: [rest] }))
    expect(h.differentSpans).toEqual([
      {
        from: at(MON, 17, 30),
        until: at(MON, 18, 30),
        planned: "leisure",
        was: "rest",
      },
    ])
  })

  it("counts skips apart from practice done", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        skips: [{ hour: at(MON, 19), practice: "topik", why: "No time" }],
      })
    )
    expect(h.practice).toMatchObject({ done: 0, skipped: 1 })
  })
})

describe("CLO8: a gap is time nothing answers: facts and skipped hours are not gaps", () => {
  it("work and the drive are not asked about; a skipped hour is answered", () => {
    const w = world(at(MON, 20), {
      skips: [{ hour: at(MON, 19), practice: "topik", why: "Too tired" }],
    })
    const g = gaps(MON, w)
    for (const span of g) {
      expect(span.until <= at(MON, 8, 30) || span.from >= at(MON, 17, 30)).toBe(
        true
      )
      expect(
        span.from >= at(MON, 20) ||
          span.until <= at(MON, 19) ||
          span.from >= at(MON, 20)
      ).toBe(true)
    }
    expect(g.map((s) => [s.from, s.until])).toEqual([
      [at(MON, 0), at(MON, 8, 30)],
      [at(MON, 17, 30), at(MON, 19)],
    ])
  })
})

describe("CLO7: saving a span drops a same-kind guess past its edge and takes in a short sliver", () => {
  it("waking at 07:00 drops the guess of sleep after it", () => {
    const w = world(at(MON, 20))
    const r = around(
      { from: at(MON, 0, 30), until: at(MON, 7) },
      "sleep",
      kept,
      w
    )
    expect(r.drop).toEqual([{ from: at(MON, 7), until: at(MON, 7, 30) }])
    expect(r.save).toEqual({ from: at(MON, 0, 30), until: at(MON, 7) })
  })
  it("a guess of another kind shorter than the sliver is taken in", () => {
    const w = world(at(MON, 20))
    const r = around(
      { from: at(MON, 7, 30), until: at(MON, 8, 10) },
      "rest",
      kept,
      w
    )
    expect(r.save.until).toBe(at(MON, 8, 30))
    expect(r.drop).toEqual([])
  })
  it("a longer guess of another kind is left alone", () => {
    const w = world(at(MON, 20))
    const r = around(
      { from: at(MON, 1, 30), until: at(MON, 6) },
      "rest",
      kept,
      w
    )
    expect(r.save).toEqual({ from: at(MON, 1, 30), until: at(MON, 6) })
    expect(r.drop).toEqual([])
  })
})
