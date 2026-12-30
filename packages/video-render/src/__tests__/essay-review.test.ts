import { describe, expect, it } from "vitest"

import {
  ESSAY_REVIEW_SCHEMA,
  EssayReviewSchema,
  firstMinute,
  linesOfShare,
  markFindings,
  newWords,
  readHeard,
  reviewProblems,
  sheetScores,
} from "@video-render/essay-review"
import type {
  EssayReview,
  EssayReviewPlan,
  Finding,
  Heard,
  MarkedSheet,
  ReviewedLine,
} from "@video-render/essay-review"

const line = (n: number, words: string): ReviewedLine => ({
  n,
  spoken: { said: words },
  words,
})
const TEN = Array.from({ length: 10 }, (_, i) =>
  line(i + 1, "ten words are said in this line and no more")
)

const PLAN: EssayReviewPlan = {
  goal: "know which page to open first",
  audience: "strangers",
  setting: "someone keeps a small server",
  promises: ["says which page is first", "says what to do when it is red"],
  questions: [1, 2, 3, 4].map((n) => ({
    ask: `question ${String(n)}`,
    facts: ["one", "two", "three"],
    need: 2,
  })),
}

const five = <T>(value: T): Array<T> => Array.from({ length: 5 }, () => value)
const heard = (over: Partial<Heard> = {}): Heard => ({
  sheets: {
    nothing: five([0.1, 0.1, 0.1, 0.1]),
    whole: five([0.9, 0.9, 0.9, 0.9]),
    start: five([0.5, 0.5, 0.5, 0.5]),
    middle: five([0.3, 0.3, 0.3, 0.3]),
    end: five([0.1, 0.1, 0.1, 0.1]),
  },
  marks: five([]),
  purposes: five({ heardAs: "to teach", isGoal: true }),
  kept: five([true, true]),
  ...over,
})

const REVIEW: EssayReview = {
  schema: ESSAY_REVIEW_SCHEMA,
  goal: PLAN.goal,
  at: "2026-12-24T04:00:00.000Z",
  audience: "owner",
  models: { listener: "small", marker: "large", viewer: "middle" },
  lines: [
    { said: "Open the first page and read the six squares on it" },
    { said: "Green is fine and red is a problem to look into" },
    { take: "note-01", fromMs: 1_000, toMs: 9_000, words: 20 },
  ],
  scores: { nothing: 0.1, whole: 0.9, start: 0.4, middle: 0.4, end: 0.4 },
  rent: { start: 0.4, middle: 0.4, end: 0.4 },
  panel: null,
  findings: [],
}

const PANEL: EssayReview["panel"] = {
  opening: { stayed: 4, wants: 5, bar: 4, leftAt: ["um"], judged: [] },
  stretches: [{ words: "green is fine", nothing: 0, stopped: 2 }],
}

describe("what each listener hears", () => {
  it("splits by words, so a long line counts for more", () => {
    expect(linesOfShare(TEN, "whole")).toHaveLength(10)
    expect(linesOfShare(TEN, "start").map((l) => l.n)).toEqual([1, 2])
    expect(linesOfShare(TEN, "end").map((l) => l.n)).toEqual([8, 9, 10])
    const long = [line(1, "word ".repeat(90)), line(2, "word ".repeat(10))]
    expect(linesOfShare(long, "end").map((l) => l.n)).toEqual([2])
  })

  it("asks the purpose after about a minute", () => {
    const lines = Array.from({ length: 9 }, (_, i) =>
      line(i + 1, "word ".repeat(50))
    )
    expect(firstMinute(lines)).toHaveLength(4)
  })
})

describe("a sheet's score", () => {
  it("counts each fact once, up to what the question needs, and none it lacks", () => {
    expect(sheetScores(PLAN, [[1, 2, 3], [1, 1], [9, 0], []])).toEqual([
      1, 0.5, 0, 0,
    ])
  })
})

describe("the rent", () => {
  it("takes off what a listener who heard nothing knew", () => {
    const { rent, findings } = readHeard(PLAN, TEN, heard())
    expect(rent.start).toBeCloseTo(0.5)
    expect(rent.end).toBeCloseTo(0)
    expect(findings).toEqual([])
  })

  it("is unknown, and says so, when the whole teaches next to nothing", () => {
    const sheets = { ...heard().sheets, nothing: five([0.9, 0.9, 0.9, 0.9]) }
    const read = readHeard(PLAN, TEN, heard({ sheets }))
    expect(read.rent).toEqual({ start: null, middle: null, end: null })
    expect(read.findings.map((f) => f.kind)).toEqual(["teaches-little"])
  })

  it("finds a quarter that stands in for the whole", () => {
    const sheets = { ...heard().sheets, end: five([0.9, 0.9, 0.9, 0.9]) }
    const read = readHeard(PLAN, TEN, heard({ sheets }))
    expect(read.findings.map((f) => f.kind)).toEqual(["stands-in"])
  })
})

describe("a finding", () => {
  it("is a question the whole leaves unanswered, a promise or a purpose most miss", () => {
    const sheets = { ...heard().sheets, whole: five([0.9, 0.9, 0.9, 0.2]) }
    const missed = { heardAs: "to entertain", isGoal: false }
    const got = { heardAs: "to teach", isGoal: true }
    const read = readHeard(
      PLAN,
      TEN,
      heard({
        sheets,
        purposes: [missed, missed, missed, got, got],
        kept: [
          [true, false],
          [true, false],
          [false, false],
          [true, true],
          [false, true],
        ],
      })
    )
    expect(read.findings.map((f) => f.kind)).toEqual([
      "purpose",
      "promise",
      "untaught",
    ])
    expect(read.findings[1]?.says).toContain("when it is red")
  })

  it("is what most markers flag, as one stretch, and never what two do", () => {
    const flag = (from: number, to: number): MarkedSheet => [
      { mark: "repeat", from, to, says: "again" },
    ]
    expect(
      markFindings(TEN, [flag(2, 4), flag(3, 5), flag(3, 4), flag(4, 4), []])
    ).toMatchObject([{ kind: "repeat", lines: [3, 4], answer: null }])
    expect(markFindings(TEN, [flag(2, 4), flag(2, 4), [], [], []])).toEqual([])
  })
})

describe("whether a script can be voiced on its review", () => {
  const more = Array.from({ length: 8 }, (_, i) => ({
    said: `line ${String(i)} says something of its own that nobody else says`,
  }))
  const long = { ...REVIEW, lines: [...REVIEW.lines, ...more] }

  it("can when it is the script reviewed, or that with lines cut or moved", () => {
    expect(reviewProblems(long, long.lines)).toEqual([])
    expect(reviewProblems(long, long.lines.slice(3).reverse())).toEqual([])
  })

  it("can after a word is changed for the voice", () => {
    const [first, ...rest] = long.lines
    expect(first).toBeDefined()
    expect(
      reviewProblems(long, [
        { said: "Open the first page and look at the six squares on it" },
        ...rest,
      ])
    ).toEqual([])
  })

  it("can't once much of it is new", () => {
    expect(
      reviewProblems(long, [
        ...long.lines,
        { said: "zebras quietly gallop across frozen lakes ".repeat(5) },
      ])
    ).toHaveLength(1)
  })

  it("can't play more of a take than was reviewed, and can play less", () => {
    const span = { take: "note-01", fromMs: 2_000, toMs: 8_000 }
    expect(reviewProblems(REVIEW, [span])).toEqual([])
    // Twice is more, though two halves are not.
    expect(reviewProblems(REVIEW, [span, span])).not.toEqual([])
    const halves = [
      { ...span, toMs: 5_000 },
      { ...span, fromMs: 5_000 },
    ]
    expect(reviewProblems(REVIEW, halves)).toEqual([])
    // Spans reviewed as they overlap still play as they were.
    const lines = [
      { take: "note-01", fromMs: 0, toMs: 10_000, words: 20 },
      { take: "note-01", fromMs: 9_800, toMs: 20_000, words: 20 },
    ]
    expect(reviewProblems({ ...REVIEW, lines }, lines)).toEqual([])
    expect(reviewProblems(REVIEW, [{ ...span, toMs: 9_500 }])).toHaveLength(1)
    expect(reviewProblems(REVIEW, [{ ...span, take: "note-02" }])).toHaveLength(
      1
    )
  })

  it("can't while a finding has no answer, and can once one is kept with why", () => {
    const finding: Finding = {
      kind: "unneeded",
      lines: [2, 3],
      says: "could go",
      answer: null,
    }
    const open = { ...REVIEW, findings: [finding] }
    expect(reviewProblems(open, REVIEW.lines)).toEqual([
      "unneeded (lines 2 to 3) has no answer: could go",
    ])
    const answer = { did: "kept" as const, why: "the owner's own story" }
    expect(
      reviewProblems(
        { ...REVIEW, findings: [{ ...finding, answer }] },
        REVIEW.lines
      )
    ).toEqual([])
  })

  it("can't while strangers want its opening less than the bar, whatever is answered", () => {
    const opening = { stayed: 5, wants: 3.9, bar: 4, leftAt: [], judged: [] }
    const under = { ...REVIEW, panel: { opening, stretches: [] } }
    expect(reviewProblems(under, REVIEW.lines)).toHaveLength(1)
    const over = { ...REVIEW, panel: PANEL }
    expect(reviewProblems(over, REVIEW.lines)).toEqual([])
  })

  it("can't once a word of its first seconds changes, though the rest may", () => {
    const words = Array.from({ length: 120 }, (_, i) => `w${String(i)}`)
    const said = (at: number): Array<{ said: string }> => [
      { said: words.map((w, i) => (i === at ? "new" : w)).join(" ") },
    ]
    const review = { ...REVIEW, panel: PANEL, lines: said(-1) }
    expect(reviewProblems(review, said(-1))).toEqual([])
    expect(reviewProblems(review, said(0))).toHaveLength(1)
    expect(reviewProblems(review, said(24))).toHaveLength(1)
    expect(reviewProblems(review, said(25))).toEqual([])
  })

  it("can't once its opening is new, though little of the whole is", () => {
    const body = Array.from({ length: 60 }, (_, i) => ({
      said: `line ${String(i)} says something of its own that nobody else says`,
    }))
    const review = {
      ...REVIEW,
      panel: PANEL,
      lines: [...REVIEW.lines, ...body],
    }
    const hook = "Hello there and welcome back to one more of my long videos"
    const now = [{ said: hook }, { said: hook.toUpperCase() }, ...review.lines]
    expect(reviewProblems(review, now)).toContainEqual(
      expect.stringContaining("of the opening's words are new")
    )
    expect(reviewProblems({ ...review, panel: null }, now)).toEqual([])
    // Nor another of the owner's recordings, moved to the front.
    const takes = [
      { take: "one", fromMs: 0, toMs: 60_000, words: 150 },
      { take: "two", fromMs: 0, toMs: 60_000, words: 150 },
    ]
    const spoken = { ...REVIEW, panel: PANEL, lines: takes }
    expect(reviewProblems(spoken, takes)).toEqual([])
    expect(reviewProblems(spoken, [...takes].reverse())).toHaveLength(2)
    const halves = [
      { take: "one", fromMs: 0, toMs: 30_000 },
      { take: "one", fromMs: 30_000, toMs: 60_000 },
    ]
    expect(reviewProblems(spoken, halves)).toEqual([])
  })

  it("can't once its lines are said over again", () => {
    expect(
      reviewProblems({ ...REVIEW, lines: more }, [...more, ...more])
    ).toHaveLength(1)
  })

  it("counts the owner's own words in the whole a new line is a share of", () => {
    const talk = { take: "note-01", fromMs: 0, toMs: 600_000 }
    const review = {
      ...REVIEW,
      lines: [{ said: "And what came next" }, { ...talk, words: 1_500 }],
    }
    const link = { said: "So how did you find out that it was broken" }
    expect(reviewProblems(review, [...review.lines, link])).toEqual([])
    // Only while they still play: a take cut, or cut short, holds nothing open.
    expect(reviewProblems(review, [link])).toHaveLength(1)
    expect(
      reviewProblems(review, [{ ...talk, toMs: 6_000 }, link])
    ).toHaveLength(1)
  })

  it("can't cut lines to pay for new ones made of the same common words", () => {
    const reviewed = ["the cat is on the mat", "is the dog in the house"]
    expect(newWords(reviewed, ["the cat is on the mat"])).toBe(0)
    expect(
      newWords(reviewed, ["the cat is on the mat", "in the dog is the cat"])
    ).toBe(2)
  })

  it("counts a line joined to another as one new word", () => {
    expect(newWords(["one two", "three four"], ["one two three four"])).toBe(1)
  })
})

describe("a review's file", () => {
  it("must be made since viewers read openings, and say whether they did", () => {
    const parses = (over: object): boolean =>
      EssayReviewSchema.safeParse({ ...REVIEW, ...over }).success
    expect(parses({ audience: "strangers", panel: PANEL })).toBe(true)
    expect(parses({ audience: "strangers" })).toBe(false)
    expect(parses({ schema: "some-ui.essay-review/1" })).toBe(false)
    expect(parses({ audience: undefined })).toBe(false)
    expect(parses({ panel: undefined })).toBe(false)
  })

  it("reads back, and refuses an answer with no reason", () => {
    expect(EssayReviewSchema.safeParse(REVIEW).success).toBe(true)
    const finding = {
      kind: "repeat",
      lines: null,
      says: "again",
      answer: { did: "kept", why: " " },
    }
    expect(
      EssayReviewSchema.safeParse({ ...REVIEW, findings: [finding] }).success
    ).toBe(false)
  })
})
