import {
  INTERVIEW_SCALE_FLOOR,
  interviewEssayFit,
  interviewOpenFit,
  interviewQuestionFit,
  sampleInterviewEssay,
} from "@some-ui/video-render"
import type { InterviewEssay, InterviewFitScene } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

/** The height of the card a scene's content is drawn in (`essay-card`'s `CARD`). */
const CARD_HEIGHT = 514

/** Prose of wide words, as the ui-fit page grows it. */
const WIDE = ["Whenever", "MOMENTUM", "Woodworking", "Malformed", "wandering"]
const wide = (n: number): string =>
  Array.from({ length: n }, (_, i) => WIDE[i % WIDE.length]).join(" ")

function sample(): InterviewEssay {
  const parsed = sampleInterviewEssay()
  if (!parsed.ok) throw new Error(parsed.problems.join("; "))
  return structuredClone(parsed.value)
}

const sceneOf = (essay: InterviewEssay, id: string): InterviewFitScene => {
  const scene = interviewEssayFit(essay).scenes.find((s) => s.id === id)
  if (scene === undefined) throw new Error(`no scene ${id}`)
  return scene
}

describe("EF2: the interview essay's model", () => {
  it("sets the sample's every scene with words of its own whole, at its size", () => {
    const fit = interviewEssayFit(sample())
    expect(fit.problems).toEqual([])
    expect(fit.scenes.map((s) => s.id)).toEqual([
      "open",
      "question-1",
      "answer-1",
      "faults-1",
      "model-1",
      "beside-1",
      "question-2",
      "answer-2",
      "model-2",
      "beside-2",
      "card-1",
      "reading-1",
      "heard-1",
      "card-2",
      "reading-2",
      "next",
    ])
    for (const scene of fit.scenes) {
      expect(scene.scale, scene.id).toBe(1)
      expect(scene.clamp, scene.id).toBeNull()
    }
  })

  it("sets a longer text smaller, a step at a time, down to the floor", () => {
    const scales = [40, 120, 200, 260].map((n) => {
      const essay = sample()
      for (const q of essay.questions) q.model.said = wide(n)
      return sceneOf(essay, "model-1").scale
    })
    expect(scales[0]).toBe(1)
    expect(scales.at(-1)).toBeGreaterThanOrEqual(INTERVIEW_SCALE_FLOOR)
    expect([...scales].sort((a, b) => b - a)).toEqual(scales)
    expect(new Set(scales).size).toBeGreaterThan(2)
  })

  it("measures a text as the stage prints it: backticks drawn as they are, but a note's code spans as code", () => {
    // Backticks the stage prints in the sans face are as wide as the same
    // letters with the backticks swapped for another sans glyph; drawn as
    // code, they would set narrower.
    const at = (prompt: string): number => {
      const essay = sample()
      for (const q of essay.questions) q.prompt = prompt
      return sceneOf(essay, "question-1").h
    }
    const words = Array.from({ length: 24 }, () => "`MmWw`").join(" ")
    expect(at(words)).toBe(at(words.replaceAll("`", "'")))
    const noted = (note: string): number => {
      const essay = sample()
      const [first] = essay.questions
      if (first?.answer.kind !== "take") throw new Error("the sample changed")
      first.answer.marks = first.answer.marks.map(() => ({
        mark: "partly" as const,
        note,
      }))
      return sceneOf(essay, "beside-1").h
    }
    const spans = Array.from({ length: 30 }, () => "`MmWwMmWw`").join(" ")
    expect(noted(spans)).toBeLessThan(noted(spans.replaceAll("`", "'")))
  })

  it("clamps a transcript and a script of any length, refusing neither", () => {
    const essay = sample()
    essay.opening = { transcript: wide(3000) }
    for (const q of essay.questions)
      if (q.answer.kind === "take") q.answer.transcript = wide(3000)
    for (const r of essay.reads) {
      r.script = Array.from({ length: 80 }, () => wide(25)).join("\n")
      if (r.answer.kind === "take") r.answer.transcript = wide(3000)
    }
    const fit = interviewEssayFit(essay)
    expect(fit.problems).toEqual([])
    for (const id of ["opening", "answer-1", "card-1", "card-2", "reading-1"]) {
      const scene = sceneOf(essay, id)
      expect(scene.scale, id).toBe(INTERVIEW_SCALE_FLOOR)
      expect(scene.clamp, id).toBeGreaterThan(5)
      expect(scene.h, id).toBeLessThanOrEqual(CARD_HEIGHT)
    }
  })

  it("refuses the routine's words the frame can't hold even at the floor, naming what to shorten", () => {
    const essay = sample()
    for (const q of essay.questions) {
      q.model.said = wide(900)
      if (q.answer.kind === "silence") q.answer.guess = wide(900)
    }
    essay.next.topics = Array.from({ length: 30 }, () => wide(20))
    const problems = interviewEssayFit(essay).problems
    expect(problems.map((p) => p.replace(/\d+ px/, "N px"))).toEqual([
      "a-time-you model (model-1) runs about N px past the frame at its smallest: shorten the model answer",
      "why-this-role answer (answer-2) runs about N px past the frame at its smallest: shorten the guess at why",
      "why-this-role model (model-2) runs about N px past the frame at its smallest: shorten the model answer",
      "next (next) runs about N px past the frame at its smallest: shorten next week's topics, or list fewer",
    ])
  })

  it("holds a week's company and role at the Monday routine's bounds, and refuses its questions past what the frame holds", () => {
    const essay = sample()
    essay.company = { name: wide(4), about: wide(60) }
    essay.role = { title: wide(8), about: wide(60) }
    expect(interviewEssayFit(essay).problems).toEqual([])
    expect(interviewOpenFit(essay)).toEqual([])
    expect(
      interviewOpenFit({
        company: { name: wide(4), about: wide(400) },
        role: essay.role,
      }).map((p) => p.replace(/\d+ px/, "N px"))
    ).toEqual([
      "week: its company and role run about N px past the essay's open scene at its smallest: shorten them",
    ])
    for (const q of essay.questions)
      expect(interviewQuestionFit(q), q.id).toEqual([])
    const long = {
      id: "q",
      prompt: wide(50),
      guidelines: Array.from({ length: 5 }, () => wide(40)),
    }
    expect(
      interviewQuestionFit(long).map((p) => p.replace(/\d+ px/, "N px"))
    ).toEqual([
      "q: its prompt and guidelines run about N px past the essay's question scene at its smallest: shorten them, or ask fewer guidelines",
      "q: its prompt and guidelines run about N px past the essay's beside scene at its smallest: shorten them, or ask fewer guidelines",
    ])
  })
})
