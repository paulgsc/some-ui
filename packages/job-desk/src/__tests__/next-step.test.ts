import type { NextStepAnswer } from "@job-desk/next-step"
import { NextStepAnswerSchema, standingAnswers } from "@job-desk/next-step"
import { describe, expect, it } from "vitest"

const GO = {
  id: "a1",
  outcomeId: "mail-1",
  at: "2026-12-09T10:00:00Z",
  answer: "go",
  readiness: "unsure",
} satisfies NextStepAnswer

const { readiness: _, ...BASE } = GO

describe("an answer to a next step", () => {
  it.each([
    [
      "a scheduled step on a day",
      { ...BASE, answer: "scheduled", on: "2026-12-12" },
    ],
    ["a scheduled step with no day", { ...BASE, answer: "scheduled" }],
    ["a retired go, still read", GO],
    [
      "a go with how ready left unsaid and a note",
      { ...BASE, answer: "go", note: "Short notice" },
    ],
    ["a done", { ...BASE, answer: "done" }],
    ["a no-go", { ...BASE, answer: "no-go" }],
    [
      "a no-go and why, from before C3087",
      { ...BASE, answer: "no-go", reason: "interview", note: "Timed" },
    ],
  ])("takes %s", (_, value) => {
    expect(NextStepAnswerSchema.safeParse(value).success).toBe(true)
  })

  it.each([
    ["a reason on a go", { ...GO, reason: "pay" }],
    ["a day on a done", { ...BASE, answer: "done", on: "2026-12-12" }],
    [
      "a day with a time",
      { ...BASE, answer: "scheduled", on: "2026-12-12T09:00:00Z" },
    ],
    [
      "a null day, which is left out instead",
      { ...BASE, answer: "scheduled", on: null },
    ],
    [
      "a readiness on a scheduled",
      { ...BASE, answer: "scheduled", readiness: "ready" },
    ],
    ["a readiness on a no-go", { ...GO, answer: "no-go", reason: "pay" }],
    ["a reason beyond the set", { ...BASE, answer: "no-go", reason: "mood" }],
    ["a note past 500 characters", { ...GO, note: "a".repeat(501) }],
    ["an empty note, which is left out instead", { ...GO, note: "" }],
    ["a null readiness, which is left out instead", { ...GO, readiness: null }],
  ])("refuses %s", (_, value) => {
    expect(NextStepAnswerSchema.safeParse(value).success).toBe(false)
  })

  it("stands by the newest per outcome, by when, then by id", () => {
    const no: NextStepAnswer = {
      id: "a0",
      outcomeId: "mail-1",
      at: "2026-12-08T10:00:00Z",
      answer: "no-go",
      reason: "timing",
    }
    const tie: NextStepAnswer = { ...BASE, id: "a2", answer: "done" }
    const other: NextStepAnswer = { ...no, outcomeId: "mail-2" }
    const standing = standingAnswers([GO, no, other, tie, GO])
    expect(standing.get("mail-1")).toBe(tie)
    expect(standing.get("mail-2")).toBe(other)
    expect(standingAnswers([GO, no]).get("mail-1")).toBe(GO)
  })
})
