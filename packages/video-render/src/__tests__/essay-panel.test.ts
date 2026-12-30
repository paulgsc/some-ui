import { describe, expect, it } from "vitest"

import {
  ESSAY_PANEL_POLICY,
  JudgedOpeningsSchema,
  openingOf,
  openingProblem,
  openingVerdict,
  inOwnOrder,
  stretchesOf,
  stretchProblems,
  stretchVerdict,
  ViewedStretchSchema,
} from "@video-render/essay-panel"
import type { ViewedOpening } from "@video-render/essay-panel"

const viewed = (...wants: ReadonlyArray<number>): Array<ViewedOpening> =>
  wants.map((w, i) => ({
    number: i + 1,
    stays: w >= 5,
    leftAt: w >= 5 ? null : "um",
    wants: w,
  }))
const judged = (
  liked: boolean,
  ...wants: ReadonlyArray<number>
): Parameters<typeof openingVerdict>[1][number] => ({
  opening: { name: "one", liked, verdict: "said so", words: "words" },
  viewed: viewed(...wants),
})
const RULER = [
  judged(true, 7, 7, 7, 7, 7),
  judged(true, 5, 5, 5, 5, 5),
  judged(false, 3, 3, 3, 3, 3),
  judged(false, 1, 1, 1, 1, 1),
]
const problemOf = (own: Array<ViewedOpening>): string | null => {
  const { bar, ...verdict } = openingVerdict(own, RULER)
  if (bar === null) throw new Error("void")
  return openingProblem({ opening: { ...verdict, bar }, stretches: [] })
}

describe("the opening's bar", () => {
  it("is halfway between the least wanted liked opening and the most wanted rejected one", () => {
    expect(openingVerdict(viewed(1, 1, 1, 1, 1), RULER).bar).toBe(4)
    expect(problemOf(viewed(4, 4, 4, 4, 4))).toBeNull()
    expect(problemOf(viewed(4, 4, 4, 3, 4))).toContain("under the 4.00")
  })

  it("isn't cleared by one viewer already sold on the subject", () => {
    expect(problemOf(viewed(3, 3, 3, 3, 10))).not.toBeNull()
  })

  it("is void where a rejected opening is wanted as much as a liked one", () => {
    const over = [...RULER, judged(false, 5, 5, 5, 5, 5)]
    expect(openingVerdict(viewed(9, 9, 9, 9, 9), over).bar).toBeNull()
  })
})

describe("the openings the owner has judged", () => {
  it("need two of each kind to measure by", () => {
    const of = (...liked: ReadonlyArray<boolean>): boolean =>
      JudgedOpeningsSchema.safeParse({
        schema: "podcast.openings/1",
        openings: liked.map((l) => judged(l).opening),
      }).success
    expect(of(true, true, false, false)).toBe(true)
    expect(of(true, true, true, false)).toBe(false)
    expect(of(true, false, false, false)).toBe(false)
  })
})

describe("what a viewer says", () => {
  it("goes to the opening it is about, whatever order they read or answer in", () => {
    // The third opening was read first, the first second, the second last.
    const said = (number: number, wants: number): ViewedOpening => ({
      number,
      stays: true,
      leftAt: null,
      wants,
    })
    const answers = [said(2, 1), said(3, 2), said(1, 3)]
    expect(inOwnOrder([2, 0, 1], answers).map((v) => v?.wants)).toEqual([
      1, 2, 3,
    ])
    expect(inOwnOrder([1, 0], [said(1, 3)])[0]).toBeUndefined()
  })

  it("is nothing when it is a word for nothing", () => {
    const takes = (said: string | null): string | null =>
      ViewedStretchSchema.parse({ takes: said, stops: false }).takes
    for (const said of [null, "", "null", "Nothing.", "none", '"N/A"'])
      expect(takes(said)).toBeNull()
    for (const said of ["nothing opens the file faster", "아무것도 아니다"])
      expect(takes(said)).toBe(said)
  })
})

describe("what viewers read", () => {
  const words = Array.from({ length: 400 }, (_, i) => String(i))

  it("is an opening of one length, and stretches from start to end", () => {
    expect(openingOf(words.join(" ")).split(" ")).toHaveLength(
      ESSAY_PANEL_POLICY.openingWords
    )
    const first = stretchesOf(words.join(" "), () => 0)
    const last = stretchesOf(words.join(" "), () => 0.999)
    expect(first).toHaveLength(ESSAY_PANEL_POLICY.stretches)
    expect(first[0]).toMatch(/^0 1 /u)
    expect(last.at(-1)).toMatch(/ 398 399$/u)
    for (const stretch of [...first, ...last])
      expect(stretch.split(" ")).toHaveLength(ESSAY_PANEL_POLICY.stretchWords)
  })

  it("is the whole of a script shorter than a stretch, once", () => {
    expect(stretchesOf("only a few words", () => 0.5)).toEqual([
      "only a few words",
    ])
  })
})

describe("a stretch", () => {
  const of = (nothing: number, stopped: number): Array<string> =>
    stretchProblems({
      opening: { stayed: 5, wants: 5, bar: 4, leftAt: [], judged: [] },
      stretches: [
        stretchVerdict(
          "some words",
          Array.from({ length: 10 }, (_, i) => ({
            takes: i < nothing ? null : "a thing",
            stops: i < stopped,
          }))
        ),
      ],
    })

  it("is a finding when most take nothing from it, or nobody would stop for it", () => {
    expect(of(5, 1)).toEqual([])
    expect(of(6, 5)[0]).toContain("6 of 10 take nothing")
    expect(of(0, 0)[0]).toContain("nobody would stop")
  })
})
