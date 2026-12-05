/** A number a scene says agrees with the data card it shows (PDIP4, #3664). */
import { agreementProblems } from "@video-render/agreement"
import type { BurnIn, Shot } from "@video-render/cut-list"
import { parseCutList } from "@video-render/cut-list"
import { cutList, shot } from "@video-render/testing"
import { describe, expect, it } from "vitest"

/** A bars card of made-up teams: one series, each row's value and note. */
const bars = (
  rows: ReadonlyArray<{ label: string; value: number; note?: string }>
): BurnIn => ({
  kind: "bars",
  params: {
    kicker: "Week 9",
    title: "Points per drive",
    series: ["points"],
    rows: rows.map((r, i) => ({
      label: r.label,
      values: [r.value],
      note: r.note ?? "",
      atMs: i * 400,
    })),
  },
})

/** A scene saying `narration` over `burnIns`. */
const said = (narration: string, burnIns: ReadonlyArray<BurnIn>): Shot =>
  shot("verdict-1", {
    picture: { kind: "card" },
    spoken: { role: "scene", narration },
    burnIns: [...burnIns],
  })

const problems = (narration: string, card: BurnIn): ReadonlyArray<string> =>
  agreementProblems(cutList([said(narration, [card])]))

const CARD = bars([
  { label: "Harbor Owls", value: 2.4167 },
  { label: "Mesa Foxes", value: 1.88, note: "605 of 625" },
])

describe("a number a scene says", () => {
  it("agrees at the precision it is said to", () => {
    for (const line of [
      "The Owls score 2.42 points a drive.",
      "The Owls score 2.4 points a drive.",
      "The Owls score two point four points a drive.",
      "That's 605 of 625 snaps.",
    ])
      expect([line, problems(line, CARD)]).toEqual([line, []])
  })

  it("is refused when the card holds no such number, naming it as said", () => {
    expect(problems("The Owls score 2.5 points a drive.", CARD)).toEqual([
      'verdict-1: it says "2.5", and its card holds no such number: say the card\'s number, or fix the card (PDIP4)',
    ])
    expect(problems("The Foxes take 610 snaps.", CARD)).toHaveLength(1)
  })

  it("said as a percent agrees with a share", () => {
    const share = bars([{ label: "Harbor Owls", value: 0.623 }])
    expect(problems("They convert 62 percent of third downs.", share)).toEqual(
      []
    )
    expect(problems("They convert 62% of third downs.", share)).toEqual([])
    expect(problems("They convert 64 percent of third downs.", share)).toEqual([
      'verdict-1: it says "64", and its card holds no such number: say the card\'s number, or fix the card (PDIP4)',
    ])
  })

  it("agrees with a stacked bar's total", () => {
    const stacked: BurnIn = {
      kind: "bars",
      params: {
        kicker: "Week 9",
        title: "Snaps",
        series: ["run", "pass"],
        rows: [{ label: "Owls", values: [240, 365], atMs: 0 }],
      },
    }
    expect(problems("The Owls ran 605 plays.", stacked)).toEqual([])
  })

  it("isn't checked when it is a small count, an ordinal or a year", () => {
    for (const line of [
      "Bet one of six goes to the Owls.",
      "The third bet is the Foxes.",
      "The twenty-first pick of the 2025 season.",
      "Their 21st drive stalls.",
    ])
      expect([line, problems(line, CARD)]).toEqual([line, []])
  })

  it("is read from the take's words too", () => {
    const heard = shot("verdict-2", {
      picture: { kind: "card" },
      burnIns: [CARD],
      take: {
        file: "takes/v2.wav",
        inMs: 0,
        outMs: 1_000,
        words: [
          { text: "Three", startMs: 0, endMs: 200 },
          { text: "point", startMs: 200, endMs: 400 },
          { text: "one.", startMs: 400, endMs: 600 },
        ],
      },
    })
    expect(agreementProblems(cutList([heard]))).toHaveLength(1)
  })

  it("isn't checked in a scene that shows no data card", () => {
    const bare = said("They score 9.9 points a drive.", [])
    expect(agreementProblems(cutList([bare]))).toEqual([])
  })
})

describe("a cut list", () => {
  it("whose line and card disagree is refused", () => {
    const parsed = parseCutList(
      cutList([said("The Owls score 2.5 points a drive.", [CARD])])
    )
    expect(parsed.ok ? [] : parsed.problems).toContain(
      'verdict-1: it says "2.5", and its card holds no such number: say the card\'s number, or fix the card (PDIP4)'
    )
  })
})
