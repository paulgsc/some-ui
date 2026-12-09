import { z } from "zod"

import { EventIdSchema } from "./shared"

/**
 * The owner's answer to a job that waits on them (JOBMAIL-FIRST, JOBMAIL-BRIEF,
 * #3789): one family, one event on home (`answered`), each answer a member.
 *
 * - `done`: I did my part (a reply answered, a screen booked). It waits on
 *   me no more.
 * - `go`: I'll take the next step. It may say how ready I feel, and the brief
 *   routine (BRIEF.md) writes a prep plan for it, a fuller one when I'm unsure
 *   or not ready (C1972).
 * - `no-go`: I won't take it, and why, from a closed set (the owner, 2026-12-09,
 *   on #3789: "what I say, especially when I reject a follow-up on a next
 *   step, is very important: why?"). The reason is data about me, joined later
 *   with how I practise. It waits on me no more, and no prep follows.
 *
 * The phone records each as an `answered` event, and home keeps it in the
 * jobs record; the decisions file (`./decisions`) shares every one, so the
 * brief routine, which cannot reach home, sees them. Every answer is kept:
 * a changed mind is a later answer, and the newest stands (`standingAnswers`).
 */

export const NEXT_STEP_ANSWERS = ["done", "go", "no-go"] as const

/**
 * Why I said no to a next step. `interview` and `assessment` both mean "I
 * don't expect to do well at it".
 */
export const NEXT_STEP_REASONS = [
  "interview",
  "assessment",
  "role",
  "company",
  "pay",
  "timing",
  "other",
] as const

/** How ready I feel for a next step I said yes to. */
export const READINESS = ["ready", "unsure", "not-ready"] as const

/** The longest note of my own an answer carries. */
export const MAX_ANSWER_NOTE = 500

export type NextStepReason = (typeof NEXT_STEP_REASONS)[number]
export type Readiness = (typeof READINESS)[number]

const answerBase = {
  /** The phone's id for the `answered` event. */
  id: EventIdSchema,
  /** The outcome or reply that waits, by its event id. */
  outcomeId: EventIdSchema,
  /** When I answered. */
  at: z.iso.datetime(),
  /** Words of my own; absent when I said none, never empty. Counted by code points, as home and the phone count it. */
  note: z
    .string()
    .min(1)
    .refine((note) => [...note].length <= MAX_ANSWER_NOTE, {
      message: `at most ${String(MAX_ANSWER_NOTE)} characters`,
    })
    .optional(),
}

/**
 * One answer, as the decisions file shares it, in the shape of the phone's
 * and home's `answered` event: a reason only on a no-go, a readiness only on
 * a go, and what was left unsaid absent, never null or empty.
 */
export const NextStepAnswerSchema = z.discriminatedUnion("answer", [
  z.strictObject({ ...answerBase, answer: z.literal("done") }),
  z.strictObject({
    ...answerBase,
    answer: z.literal("go"),
    /** Absent when I didn't say, as the `answered` event holds it. */
    readiness: z.enum(READINESS).optional(),
  }),
  z.strictObject({
    ...answerBase,
    answer: z.literal("no-go"),
    reason: z.enum(NEXT_STEP_REASONS),
  }),
])

export type NextStepAnswer = z.infer<typeof NextStepAnswerSchema>

/** Later first: by `at`, then by `id`, as the phone's `standingAnswers` orders them. */
function later(a: NextStepAnswer, b: NextStepAnswer): boolean {
  return a.at === b.at ? a.id > b.id : a.at > b.at
}

/**
 * The answer that stands for each outcome: the newest by `at`, then `id`,
 * the same order the phone reads its log by, so the routine and the phone
 * agree on what I said last. The same answer shared in two files is one.
 */
export function standingAnswers(
  answers: Iterable<NextStepAnswer>
): ReadonlyMap<string, NextStepAnswer> {
  const standing = new Map<string, NextStepAnswer>()
  for (const answer of answers) {
    const held = standing.get(answer.outcomeId)
    if (held === undefined || later(answer, held)) {
      standing.set(answer.outcomeId, answer)
    }
  }
  return standing
}
