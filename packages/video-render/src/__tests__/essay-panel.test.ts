import { describe, expect, it } from "vitest"

import {
  ESSAY_PANEL_POLICY,
  JudgedOpeningsSchema,
  openingOf,
  openingProblem,
  openingVerdict,
  stretchesOf,
  stretchProblems,
  stretchVerdict,
} from "@video-render/essay-panel"
import type { ViewedOpening } from "@video-render/essay-panel"

const viewed = (...wants: ReadonlyArray<number>): Array<ViewedOpening> =>
  wants.map((w) => ({ stays: w >= 5, leftAt: w >= 5 ? null : "um", wants: w }))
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
  const { panel } = openingVerdict(own, RULER)
  if (panel === null) throw new Error("void")
  return openingProblem({ opening: panel, stretches: [] })
}

describe("the opening's bar", () => {
  it("is halfway between the least wanted liked opening and the most wanted rejected one", () => {
    expect(openingVerdict(viewed(1, 1, 1, 1, 1), RULER).panel?.bar).toBe(4)
    expect(problemOf(viewed(4, 4, 4, 4, 4))).toBeNull()
    expect(problemOf(viewed(4, 4, 4, 3, 4))).toContain("under the 4.0")
  })

  it("isn't cleared by one viewer already sold on the subject", () => {
    expect(problemOf(viewed(3, 3, 3, 3, 10))).not.toBeNull()
  })

  it("is void where a rejected opening is wanted as much as a liked one", () => {
    const over = [...RULER, judged(false, 5, 5, 5, 5, 5)]
    expect(openingVerdict(viewed(9, 9, 9, 9, 9), over).panel).toBeNull()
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
          Array.from({ length: 5 }, (_, i) => ({
            takes: i < nothing ? null : "a thing",
            stops: i < stopped,
          }))
        ),
      ],
    })

  it("is a finding when most take nothing from it, or nobody would stop for it", () => {
    expect(of(2, 1)).toEqual([])
    expect(of(3, 5)[0]).toContain("3 of 5 take nothing")
    expect(of(0, 0)[0]).toContain("nobody would stop")
  })
})
