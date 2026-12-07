import { describe, expect, it } from "vitest"

import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { around, gaps, heldUp } from "@/lib/clock/reckon"

import { at, facts, said, world } from "./world"

const MON = 0
const kept = freeze(MON, facts(), CLOCK_POLICY, at(MON, 6))

describe("CLO6: how the plan held up compares only what was said or practiced; facts, unsaid, unremembered and skipped minutes are counted apart", () => {
  const sum = (spans: ReadonlyArray<{ from: number; until: number }>): number =>
    spans.reduce((t, s) => t + s.until - s.from, 0)

  it("nothing said: only facts and unsaid minutes", () => {
    const h = heldUp(kept, world(at(MON, 20)))
    expect(h).toMatchObject({
      asPlanned: 0,
      facts: 9 * 60,
      notSaid: 11 * 60,
      dontRemember: 0,
    })
    expect(h.different).toEqual([])
  })

  it("sleep said as guessed counts as planned", () => {
    const sleep = said({
      from: at(MON, 1, 30),
      until: at(MON, 7, 30),
      kind: "sleep",
    })
    const h = heldUp(kept, world(at(MON, 20), { checkIns: [sleep] }))
    expect(h).toMatchObject({ asPlanned: 360, notSaid: 300 })
  })

  it("an hour not remembered, rest instead of winding down, a skipped hour", () => {
    const h = heldUp(
      kept,
      world(at(MON, 20), {
        checkIns: [
          said({ from: at(MON, 0), until: at(MON, 1), kind: "unknown" }),
          said({ from: at(MON, 17, 30), until: at(MON, 18, 30), kind: "rest" }),
        ],
        skips: [{ hour: at(MON, 19), practice: "topik", why: "Too tired" }],
      })
    )
    expect(h).toMatchObject({ asPlanned: 0, dontRemember: 60, notSaid: 480 })
    expect(h.different).toEqual([
      {
        from: at(MON, 17, 30),
        until: at(MON, 18, 30),
        planned: "leisure",
        was: "rest",
      },
    ])
    expect(sum(h.different)).toBe(60)
    expect(h.practice).toMatchObject({ done: 0, skipped: 1 })
  })

  it("something said during a fact is counted with the facts, not as different (C1769)", () => {
    const rest = said({ from: at(MON, 12), until: at(MON, 13), kind: "rest" })
    const h = heldUp(kept, world(at(MON, 20), { checkIns: [rest] }))
    expect(h.different).toEqual([])
    expect(h.facts).toBe(9 * 60)
  })

  it("practice tapped live, then recorded a few minutes later, counts once", () => {
    const tapped = said({
      from: at(MON, 19),
      kind: "practice",
      practice: "topik",
    })
    const h = heldUp(
      kept,
      world(at(MON, 21), {
        checkIns: [tapped],
        recorded: [
          {
            from: at(MON, 19, 6),
            minutes: 30,
            practice: "topik",
            reached: "finished",
          },
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 1 })
  })

  it("practice tapped, then rest, then the same practice recorded later, counts twice", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        checkIns: [
          said({ from: at(MON, 19), kind: "practice", practice: "topik" }),
          said({ from: at(MON, 19, 15), kind: "rest" }),
        ],
        recorded: [
          {
            from: at(MON, 21),
            minutes: 30,
            practice: "topik",
            reached: "finished",
          },
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 2 })
  })

  it("practice tapped and another practice recorded inside it counts twice", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        checkIns: [
          said({ from: at(MON, 19), kind: "practice", practice: "topik" }),
        ],
        recorded: [
          {
            from: at(MON, 19, 10),
            minutes: 30,
            practice: "interview",
            reached: "finished",
          },
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 2 })
  })

  it("practice said, then corrected to rest over the same span, doesn't count", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        checkIns: [
          said({
            from: at(MON, 19),
            until: at(MON, 20),
            kind: "practice",
            practice: "topik",
            recordedAt: at(MON, 21),
          }),
          said({
            from: at(MON, 19),
            until: at(MON, 20),
            kind: "rest",
            recordedAt: at(MON, 21, 5),
          }),
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 0 })
  })

  it("practice corrected over only its first minutes still counts", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        checkIns: [
          said({
            from: at(MON, 19),
            until: at(MON, 20),
            kind: "practice",
            practice: "topik",
            recordedAt: at(MON, 21),
          }),
          said({
            from: at(MON, 19),
            until: at(MON, 19, 10),
            kind: "rest",
            recordedAt: at(MON, 21, 5),
          }),
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 1 })
  })

  it("practice said, with another practice recorded over its start, counts both", () => {
    const h = heldUp(
      kept,
      world(at(MON, 22), {
        checkIns: [
          said({
            from: at(MON, 19),
            until: at(MON, 20),
            kind: "practice",
            practice: "topik",
            recordedAt: at(MON, 21),
          }),
        ],
        recorded: [
          {
            from: at(MON, 19),
            minutes: 10,
            practice: "interview",
            reached: "finished",
          },
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 2 })
  })

  it("practice said and recorded at once counts once", () => {
    const tapped = said({
      from: at(MON, 19),
      kind: "practice",
      practice: "topik",
    })
    const h = heldUp(
      kept,
      world(at(MON, 21), {
        checkIns: [tapped],
        recorded: [
          {
            from: at(MON, 19, 2),
            minutes: 30,
            practice: "topik",
            reached: "finished",
          },
        ],
      })
    )
    expect(h.practice).toMatchObject({ done: 1, inPlannedHour: 1 })
  })
})

describe("CLO8: a gap is time nothing answers: facts and skipped hours are not gaps", () => {
  it("work and the drive are not asked about; a skipped hour is answered", () => {
    const w = world(at(MON, 20), {
      skips: [{ hour: at(MON, 19), practice: "topik", why: "Too tired" }],
    })
    const g = gaps(MON, w)
    expect(g.map((s) => [s.from, s.until])).toEqual([
      [at(MON, 0), at(MON, 8, 30)],
      [at(MON, 17, 30), at(MON, 19)],
    ])
  })
})

describe("CLO8: a gap never runs past now", () => {
  it("now between five-minute steps", () => {
    expect(gaps(MON, world(at(MON, 19, 52))).at(-1)?.until).toBe(
      at(MON, 19, 52)
    )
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
    expect(r.drop).toEqual([
      {
        from: at(MON, 7),
        until: at(MON, 7, 30),
        label: "Sleep",
        predictor: "sleep",
        side: "after",
      },
    ])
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
    expect(r.takenIn).toEqual([
      {
        from: at(MON, 8, 10),
        until: at(MON, 8, 30),
        label: "Getting ready",
        predictor: "sleep",
        side: "after",
      },
    ])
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
