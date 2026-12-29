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

/** `n` characters of the widest letter: one word, or words of eight. */
const wide = (n: number, spaced: boolean): string =>
  Array.from({ length: n }, (_, i) =>
    spaced && i % 9 === 8 && i < n - 1 ? " " : "W"
  ).join("")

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

  it("QZ1: is never refused for fitting within its bounds, and stays in its regions", () => {
    let drawn = 0
    for (const frame of FRAMES)
      for (const layout of layoutsOf(frame).filter(
        (l) => l === "cards" || l === "cast-cards"
      ))
        for (const spaced of [false, true])
          for (let n = 2; n <= QUIZ_MOST.choices; n++)
            for (const coded of [false, true])
              for (const state of ["asking", "bare", "full"] as const) {
                const params = {
                  kicker: "RUST · CARD 12 OF 12",
                  title: wide(QUIZ_MOST.title, spaced),
                  stamp: STAMP,
                  ...(coded
                    ? {
                        code: Array.from({ length: QUIZ_MOST.codeLines }, () =>
                          "x".repeat(QUIZ_MOST.codeColumns)
                        ).join("\n"),
                      }
                    : {}),
                  choices: LETTERS.slice(0, n).map((id) => ({
                    id,
                    text: wide(QUIZ_MOST.choice, spaced),
                    ...(state === "full"
                      ? { note: wide(QUIZ_MOST.note, spaced) }
                      : {}),
                  })),
                  ...(state === "asking" ? {} : { right: "B" }),
                  ...(state === "full"
                    ? { picked: "B", proof: wide(QUIZ_MOST.proof, spaced) }
                    : {}),
                }
                const p = quiz(params, frame, layout)
                expect(
                  p,
                  JSON.stringify([frame, spaced, n, coded, state])
                ).toMatchObject({ ok: true })
                if (!p.ok) continue
                drawn += 1
                const g = geometryOf(frame)
                const boxes = boxesOf(frameAt(p.value, 60_000))
                for (const box of boxes)
                  expect(
                    inside(box, g.regions.header) || inside(box, g.regions.body)
                  ).toBe(true)
                for (const [i, a] of boxes.entries())
                  for (const b of boxes.slice(i + 1))
                    expect(overlaps(a, b)).toBe(false)
              }
    expect(drawn).toBeGreaterThan(100)
  })
})
