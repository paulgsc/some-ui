import { agreementProblems } from "@video-render/agreement"
import type { BurnIn, Shot } from "@video-render/cut-list"
import { parseCutList } from "@video-render/cut-list"
import { cutList, shot } from "@video-render/testing"
import { describe, expect, it } from "vitest"

/** A bars card of made-up teams, one series, row by row. */
const bars = (
  rows: ReadonlyArray<{
    label: string
    values: ReadonlyArray<number>
    note?: string
  }>,
  over: Record<string, unknown> = {}
): BurnIn => ({
  kind: "bars",
  params: {
    kicker: "Pick-em",
    title: "Points per drive",
    series: rows[0]?.values.map(() => "points") ?? [],
    rows: rows.map((r, i) => ({
      label: r.label,
      values: [...r.values],
      note: r.note ?? "",
      atMs: 400 + i * 400,
    })),
    ...over,
  },
})

/** A scene saying `narration` over `card`. */
const said = (narration: string, card: BurnIn): Shot =>
  shot("verdict-1", {
    picture: { kind: "card" },
    spoken: { role: "scene", narration },
    burnIns: [card],
  })

const problems = (narration: string, card: BurnIn): ReadonlyArray<string> =>
  agreementProblems(cutList([said(narration, card)]))

/** Each line with what it is refused for, so a failure names its line. */
const each = (
  lines: ReadonlyArray<string>,
  card: BurnIn
): ReadonlyArray<[string, ReadonlyArray<string>]> =>
  lines.map((line) => [line, problems(line, card)])

const CARD = bars([
  { label: "Harbor Owls", values: [2.4167], note: "605 of 625 snaps" },
  { label: "Mesa Foxes", values: [1.88] },
])

describe("a number a scene says", () => {
  it("agrees at the precision it is said to", () => {
    const lines = [
      "The Owls score 2.42 points a drive.",
      "The Owls score two point four points a drive.",
      "That's 605 of 625 snaps.",
      "Week 9 again.",
    ]
    expect(each(lines, CARD)).toEqual(lines.map((l) => [l, []]))
  })

  it("is refused when the card holds no such number, named as said", () => {
    expect(problems("The Owls score 2.5 points a drive.", CARD)).toEqual([
      'verdict-1: it says "2.5", and its card holds no such number: say the card\'s number, or fix the card (PDIP4)',
    ])
    expect(problems("They lost 13 of them.", CARD)).toHaveLength(1)
  })

  it("agrees half a unit either way, never by a float's rounding", () => {
    expect(
      problems("It is 1.01.", bars([{ label: "A", values: [1.005] }]))
    ).toEqual([])
    expect(
      problems("It is 15 percent.", bars([{ label: "A", values: [0.145] }]))
    ).toEqual([])
    expect(
      problems("It is 1.02.", bars([{ label: "A", values: [1.005] }]))
    ).toHaveLength(1)
  })

  it("said as a percent agrees with a share", () => {
    const share = bars([{ label: "Owls", values: [0.123] }])
    const lines = [
      "They convert 12 percent.",
      "They convert 12%.",
      "They convert 12 %.",
      "They convert 12 per cent.",
      "Up 12 percentage points.",
    ]
    expect(each(lines, share)).toEqual(lines.map((l) => [l, []]))
    expect(problems("They convert 14 percent.", share)).toHaveLength(1)
  })

  it("said as a ratio agrees with a share at its denominator's precision", () => {
    const share = bars([
      { label: "Owls", values: [0.7664] },
      { label: "Rams", values: [0.026] },
    ])
    const lines = ["Motion on three plays in four.", "The Rams? One in forty."]
    expect(each(lines, share)).toEqual(lines.map((l) => [l, []]))
    expect(problems("Motion on two plays in four.", share)).toHaveLength(1)
  })

  it("said as a rank of a count agrees when the card holds both", () => {
    const ranked = bars([{ label: "Purdy", values: [0.1], note: "17th of 28" }])
    expect(problems("Seventeenth of twenty-eight starters.", ranked)).toEqual(
      []
    )
    expect(
      problems("Twentieth of twenty-eight starters.", ranked)
    ).toHaveLength(1)
  })

  it("is read whole when it is an ordinal joined to a word", () => {
    const card = bars([{ label: "Owls", values: [21, 22] }])
    const lines = [
      "The 21st-ranked defense.",
      "A twenty-first-round pick.",
      "Their twenty-second drive stalls.",
    ]
    expect(each(lines, card)).toEqual(lines.map((l) => [l, []]))
  })

  it("agrees with a stacked bar's total", () => {
    expect(
      problems(
        "They ran 605 plays.",
        bars([{ label: "Owls", values: [240, 365] }])
      )
    ).toEqual([])
  })

  it("isn't checked when it is a year or a clock time", () => {
    const lines = [
      "The 2025 season.",
      "The twenty twenty-five season.",
      "The 2025-26 season.",
      "With 12:30 left.",
    ]
    expect(each(lines, CARD)).toEqual(lines.map((l) => [l, []]))
  })

  it("never runs across two sentences, or from the script into the take", () => {
    const card = bars([{ label: "Owls", values: [20, 5] }])
    expect(
      problems("They lost twenty. Five of those were close.", card)
    ).toEqual([])
    const both = shot("verdict-2", {
      picture: { kind: "card" },
      burnIns: [card],
      spoken: { role: "scene", narration: "They lead by twenty" },
      take: {
        file: "takes/v2.wav",
        inMs: 0,
        outMs: 1_000,
        words: [
          { text: "Five", startMs: 0, endMs: 200 },
          { text: "drives.", startMs: 200, endMs: 400 },
        ],
      },
    })
    expect(agreementProblems(cutList([both]))).toEqual([])
  })

  it("never agrees with an item's time", () => {
    expect(problems("It took 400 plays.", CARD)).toHaveLength(1)
  })

  it("isn't checked in a scene that shows no data card", () => {
    const bare = shot("S", {
      spoken: { role: "scene", narration: "They score 9.9." },
    })
    expect(agreementProblems(cutList([bare]))).toEqual([])
  })
})

describe("what is checked (C1676)", () => {
  const SEVEN = bars([{ label: "Owls", values: [7] }])

  it("isn't a lone ordinal or a small count, ways of speaking", () => {
    const lines = [
      "Third-down conversions are down.",
      "In the fourth quarter they scored.",
      "Fourth-and-1.",
      "At least one of them.",
    ]
    expect(each(lines, SEVEN)).toEqual(lines.map((l) => [l, []]))
  })

  it("is a score or a run of counts, never read as a year", () => {
    for (const line of [
      "A 20-15 win.",
      "He threw 20 15-yard passes.",
      "Twenty 12-yard gains.",
      "Nineteen twenty-yard runs.",
      "He ran for 2,000 yards.",
    ])
      expect([line, problems(line, SEVEN).length > 0]).toEqual([line, true])
  })

  it("reads `seconds` as time, not as `twenty-second`", () => {
    expect(
      problems(
        "Twenty seconds left, 20 points.",
        bars([{ label: "A", values: [20] }])
      )
    ).toEqual([])
    expect(
      problems("It took twenty seconds.", bars([{ label: "A", values: [22] }]))
    ).toHaveLength(1)
  })

  it("reads a ratio with words around its joint, and `for`", () => {
    const lines = [
      "Seven of their forty-one touchdowns.",
      "Five of the last six.",
      "He went 19 for 20.",
      "He went 7-for-10.",
    ]
    const shares = [0.1707, 0.833, 0.95, 0.7]
    expect(
      lines.map((l, i) => [
        l,
        problems(l, bars([{ label: "A", values: [shares[i] ?? 0] }])),
      ])
    ).toEqual(lines.map((l) => [l, []]))
    expect(
      problems("Four of four.", bars([{ label: "A", values: [1] }]))
    ).toEqual([])
    expect(
      problems(
        "Three plays in four.",
        bars([{ label: "A", values: [75], note: "75%" }])
      )
    ).toEqual([])
  })

  it("never reads a count with `for` as a ratio, or a plain count as a percent share", () => {
    const yards = bars([{ label: "A", values: [112] }])
    const lines = [
      "He caught 7 passes for 112 yards.",
      "He ran 9 times for 112 yards.",
    ]
    expect(each(lines, yards)).toEqual(lines.map((l) => [l, []]))
    expect(
      problems(
        "One in ten drives ends in a score.",
        bars([{ label: "A", values: [13] }])
      )
    ).toHaveLength(1)
    expect(problems("One in forty drives ends in a score.", CARD)).toHaveLength(
      1
    )
  })

  it("keeps a leading point and a sign behind punctuation or a dash", () => {
    expect(
      problems("They're above .500.", bars([{ label: "A", values: [0.5] }]))
    ).toEqual([])
    expect(
      problems("They're above .500.", bars([{ label: "A", values: [500] }]))
    ).toHaveLength(1)
    for (const line of ["The EPA was (-3.5).", "The EPA was \u20133.5."])
      expect([
        line,
        problems(line, bars([{ label: "A", values: [0.1], note: "-3.5" }])),
      ]).toEqual([line, []])
  })

  it("never joins two numbers across a dash between words", () => {
    expect(
      problems(
        "They won twenty\u2014five were close.",
        bars([{ label: "A", values: [20, 5] }])
      )
    ).toEqual([])
  })
})

describe("a cut list whose line and card disagree", () => {
  it("is refused", () => {
    const parsed = parseCutList(cutList([said("They score 2.5.", CARD)]))
    expect(
      (parsed.ok ? [] : parsed.problems).some((p) => p.endsWith("(PDIP4)"))
    ).toBe(true)
  })
})
