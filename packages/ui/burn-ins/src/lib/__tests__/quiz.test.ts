/** @vitest-environment node */
import { boxesOf, frameAt, prepare, type Prepared } from "@burn-ins/lib/burn-in"
import {
  FRAMES,
  geometryOf,
  inside,
  LANDSCAPE,
  layoutsOf,
  overlaps,
  type FrameSize,
} from "@burn-ins/lib/geometry"
import { QUIZ_MARKS } from "@burn-ins/lib/quiz"
import { QUIZ_MOST } from "@burn-ins/lib/quiz-bounds"
import { SAMPLES } from "@burn-ins/lib/samples"
import { barlow, piecesOf, widthOf } from "@burn-ins/lib/text"
import { describe, expect, it } from "vitest"

const STAMP = { sources: ["paulgsc/some-ui@5f3dd29"], date: "2026-12-29" }
const LETTERS = ["A", "B", "C", "D", "E", "F"] as const

const quiz = (
  params: unknown,
  frame: FrameSize = LANDSCAPE,
  layout: "cards" | "cast-cards" = "cards"
): ReturnType<typeof prepare> =>
  prepare({ kind: "quiz", design: "quiz-v1", params }, frame, layout)

const ready = (params: unknown): Prepared => {
  const p = quiz(params)
  if (!p.ok) throw new Error(p.problems.join("; "))
  return p.value
}

const shown = (
  p: Prepared,
  t: number
): Extract<ReturnType<typeof frameAt>, { kind: "quiz" }>["frame"] => {
  const f = frameAt(p, t)
  if (f.kind !== "quiz") throw new Error(f.kind)
  return f.frame
}

const words = (p: Prepared, t: number): string =>
  shown(p, t)
    .choices.flatMap((c) => [...c.blocks, ...c.said.blocks])
    .flatMap((b) => b.rows)
    .join(" ")

const ASKING = {
  title: "Which hook?",
  stamp: STAMP,
  choices: [
    { id: "A", text: "useRef" },
    { id: "B", text: "useState" },
  ],
}

/** `n` characters of `letter`, in words of `word`. */
const wide = (n: number, letter: string, word: number): string =>
  Array.from({ length: n }, (_, i) =>
    i % (word + 1) === word && i < n - 1 ? " " : letter
  ).join("")

/** The widest letters: one the font has, and one it lacks, counted at its widest. */
const LETTERS_WIDE = ["W", "漢"]
/** Words short, long enough to waste most of a row, and unbroken. */
const WORDS = [1, 8, 24, 29, 45, 200]

describe("a quiz card", () => {
  it("asks with the choices coming in one at a time, and never says which is right", () => {
    const p = ready(ASKING)
    expect(shown(p, 0).choices).toHaveLength(0)
    const late = words(p, 60_000)
    expect(late).toBe("A useRef B useState")
  })

  it("answers with the right choice and the pick marked in words, each with its note", () => {
    const p = ready(SAMPLES.quiz)
    const before = words(p, 0)
    expect(before).toContain("done, 100, 200, 300")
    expect(before).not.toContain(QUIZ_MARKS.right)
    expect(shown(p, 0).proof).toBeNull()
    const after = words(p, 60_000)
    for (const says of [
      QUIZ_MARKS.right,
      QUIZ_MARKS.picked,
      "That needs Promise.all",
    ])
      expect(after).toContain(says)
    expect(shown(p, 60_000).proof?.block.rows.join(" ")).toContain("node")
  })

  it("marks a right pick once, and no pick as nothing", () => {
    const right = ready({ ...ASKING, right: "A", picked: "A" })
    expect(words(right, 60_000)).toContain(QUIZ_MARKS.both)
    const none = words(ready({ ...ASKING, right: "A" }), 60_000)
    expect(none).toBe(`A useRef ${QUIZ_MARKS.right} B useState`)
  })

  it("refuses what gives the answer away while asking, and letters it doesn't have", () => {
    const refused = (params: object): string => {
      const p = quiz(params)
      return p.ok ? "" : p.problems.join("; ")
    }
    expect(refused({ ...ASKING, picked: "A" })).toContain(
      "shown only with the answer"
    )
    expect(refused({ ...ASKING, right: "C" })).toContain("no choice C")
    expect(
      refused({ ...ASKING, choices: [...ASKING.choices].reverse() })
    ).toContain("lettered from A")
    expect(refused({ ...ASKING, code: "let a = 1 → 2" })).toContain('has "→"')
  })

  it("draws code and choices that give names values, which other cards refuse", () => {
    expect(quiz({ ...ASKING, title: "Is x=1 a move?", code: "x=1" }).ok).toBe(
      true
    )
  })

  it("marks nothing until the answer is, then says what settled it", () => {
    const p = ready(SAMPLES.quiz)
    const edges = (t: number): number =>
      new Set(shown(p, t).choices.map((c) => c.panel.edge)).size
    const inks = (t: number): number =>
      new Set(
        shown(p, t).choices.flatMap((c) => c.blocks.map((b) => b.style.colour))
      ).size
    expect([edges(0), inks(0)]).toEqual([1, 1])
    expect([edges(60_000), inks(60_000)]).toEqual([2, 2])
    expect(shown(p, 60_000).proof?.opacity).toBe(1)
  })

  it("gives a short program no more room than its choices can spare", () => {
    const p = ready({
      ...ASKING,
      code: Array(8).fill("x".repeat(QUIZ_MOST.codeColumns)).join("\n"),
      choices: LETTERS.slice(0, 4).map((id) => ({
        id,
        text: "a choice of some length ".repeat(4).trim().slice(0, 80),
        note: "why it is so, in a few words of its own",
      })),
      right: "A",
    })
    const f = shown(p, 60_000)
    const choice = f.choices[0]?.blocks[1]?.style.sizePx ?? 0
    expect(Math.min(choice, f.code?.type.sizePx ?? 0)).toBeGreaterThanOrEqual(
      25
    )
  })

  it("cuts a word into the longest pieces that fit", () => {
    const word = "Wi漢lß".repeat(9)
    for (const style of [
      barlow(600, 20, "#fff"),
      { ...barlow(800, 31, "#fff"), uppercase: true },
    ])
      for (const width of [
        1,
        40,
        97,
        300,
        9_000,
        // Exactly as wide as its first letters, which then fit.
        widthOf(word.slice(0, 4), style),
      ]) {
        const pieces = piecesOf(word, style, width)
        expect(pieces.join("")).toBe(word)
        pieces.forEach((piece, i) => {
          if (piece.length > 1)
            expect(widthOf(piece, style)).toBeLessThanOrEqual(width)
          const next = pieces[i + 1]?.[0]
          if (next !== undefined)
            expect(widthOf(piece + next, style)).toBeGreaterThan(width)
        })
      }
  })

  it("measures each letter of a word once, however long it is", () => {
    // Measured again at every letter, a word this long takes past the test's
    // minute, and still ends, so it fails and never hangs the run.
    const word = "x".repeat(100_000)
    const pieces = piecesOf(word, barlow(600, 20, "#fff"), Infinity)
    expect(pieces.map((piece) => piece.length)).toEqual([word.length])
  })

  // A test for each count of choices, so each has a test's whole minute on a
  // slow CI runner.
  it.each(Array.from({ length: QUIZ_MOST.choices - 1 }, (_, i) => i + 2))(
    "QZ1: is never refused for fitting within its bounds, and stays in its regions: %i choices",
    (n) => {
      const code = Array(QUIZ_MOST.codeLines)
        .fill("x".repeat(QUIZ_MOST.codeColumns))
        .join("\n")
      const styles = LETTERS_WIDE.flatMap((letter) =>
        WORDS.map(
          (word) =>
            (n: number): string =>
              wide(n, letter, word)
        )
      )
      let drawn = 0
      for (const frame of FRAMES)
        for (const layout of layoutsOf(frame).filter(
          (l) => l === "cards" || l === "cast-cards"
        ))
          for (const text of styles)
            for (const coded of [false, true])
              for (const state of [
                "asking",
                "bare",
                "wrong",
                "both",
              ] as const) {
                const full = state === "wrong" || state === "both"
                const p = quiz(
                  {
                    kicker: "TYPESCRIPT · CARD 12 OF 12",
                    title: text(QUIZ_MOST.title),
                    stamp: STAMP,
                    ...(coded ? { code } : {}),
                    choices: LETTERS.slice(0, n).map((id) => ({
                      id,
                      text: text(QUIZ_MOST.choice),
                      ...(full ? { note: text(QUIZ_MOST.note) } : {}),
                    })),
                    ...(state === "asking" ? {} : { right: "B" }),
                    ...(full
                      ? {
                          picked: state === "both" ? "B" : "A",
                          proof: text(QUIZ_MOST.proof),
                        }
                      : {}),
                  },
                  frame,
                  layout
                )
                if (!p.ok)
                  throw new Error(
                    `${text(9)} ${n} ${String(coded)} ${state}: ${p.problems.join("; ")}`
                  )
                drawn += 1
                const g = geometryOf(frame)
                const f = shown(p.value, 60_000)
                const boxes = boxesOf(frameAt(p.value, 60_000))
                const apart = boxes.every((a, i) =>
                  boxes.slice(i + 1).every((b) => !overlaps(a, b))
                )
                const within = boxes.every(
                  (box) =>
                    inside(box, g.regions.header) || inside(box, g.regions.body)
                )
                // And in each choice, its letter, text, mark and note.
                const clear = f.choices.every((c) => {
                  const parts = [...c.blocks, ...c.said.blocks].map(
                    (x) => x.box
                  )
                  return parts.every(
                    (a, i) =>
                      inside(a, c.panel.box) &&
                      parts.slice(i + 1).every((b) => !overlaps(a, b))
                  )
                })
                expect([apart, within, clear]).toEqual([true, true, true])
              }
      expect(drawn).toBeGreaterThan(200)
    }
  )
})
