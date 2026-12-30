import { z } from "zod"

import { EventIdSchema } from "./shared"

/**
 * What I did about a next step a reply asked of me (JOBMAIL-FIRST,
 * JOBMAIL-STEP, #3789): one family, one event on home (`answered`), each
 * answer a member. The owner, 2026-12-09: going through "is basically going
 * through to their portal to do whatever they want … and all the APK does is
 * record that I did that … And then we basically wait for the next stage".
 * Their answer on the states: "Scheduled, then done".
 *
 * - `scheduled`: I booked it, or set a day to do it, on the day `on` when
 *   there is one. The job then waits on that step, not on me deciding.
 * - `done`: I did my part (a reply answered, an assessment taken, a screen
 *   held). A one-step task is done straight away. It waits on me no more.
 * - `no-go`: I won't take it, and why, from a closed set (the owner,
 *   2026-12-09, on #3789: "what I say, especially when I reject a follow-up
 *   on a next step, is very important: why?"). The reason is data about me
 *   (#3802). It waits on me no more.
 * - `go`, with how ready I felt: retired (JOBMAIL-STEP). It meant "I'll take
 *   the next step" under the brief that had a prep plan behind it. Nothing
 *   offers it now, but every one already kept still reads, as the same place
 *   in the course as `scheduled` with no day (never lose the record).
 *
 * The phone records each as an `answered` event, and home keeps it in the
 * jobs record; the decisions file (`./decisions`) shares every one, but never
 * its note, its reason or how ready I felt (C3087): those stay on the phone and
 * home, since no run reads them. Files from before that carry them. Every
 * answer is kept: a changed mind is a later answer, and the newest stands
 * (`standingAnswers`).
 */

/** The answers the phone offers today; `go` is read, never offered. */
export const NEXT_STEP_ANSWERS = ["scheduled", "done", "no-go"] as const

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

/** How ready I felt for a next step I said go to: kept on a retired `go`, never asked now. */
export const READINESS = ["ready", "unsure", "not-ready"] as const

/** The longest note of my own an answer carries. */
export const MAX_ANSWER_NOTE = 500

/** A scheduled step's day: a calendar day, no time, as home holds it. */
const AnswerDaySchema = z.iso.date()

/** Whether `day` is a day a scheduled step may be set for. */
export function isAnswerDay(day: string): boolean {
  return AnswerDaySchema.safeParse(day).success
}

export type NextStepReason = (typeof NEXT_STEP_REASONS)[number]
export type Readiness = (typeof READINESS)[number]

const answerBase = {
  /** The phone's id for the `answered` event. */
  id: EventIdSchema,
  /** The outcome or reply that waits, by its event id. */
  outcomeId: EventIdSchema,
  /** When I answered. */
  at: z.iso.datetime(),
  /** Words of my own, in a file from before C3087; never empty. Counted by code points, as home and the phone count it. */
  note: z
    .string()
    .min(1)
    .refine((note) => [...note].length <= MAX_ANSWER_NOTE, {
      error: `at most ${String(MAX_ANSWER_NOTE)} characters`,
    })
    .optional(),
}

/**
 * One answer, as the decisions file shares it: a day only on a scheduled,
 * and in a file from before C3087 a reason only on a no-go and a readiness
 * only on a retired go. What was left unsaid is absent, never null or empty.
 */
export const NextStepAnswerSchema = z.discriminatedUnion("answer", [
  z.strictObject({
    ...answerBase,
    answer: z.literal("scheduled"),
    /** The day it is set for; absent when I set none. */
    on: AnswerDaySchema.optional(),
  }),
  z.strictObject({ ...answerBase, answer: z.literal("done") }),
  z.strictObject({
    ...answerBase,
    answer: z.literal("go"),
    readiness: z.enum(READINESS).optional(),
  }),
  z.strictObject({
    ...answerBase,
    answer: z.literal("no-go"),
    reason: z.enum(NEXT_STEP_REASONS).optional(),
  }),
])

export type NextStepAnswer = z.infer<typeof NextStepAnswerSchema>

/** What orders the answers to one step. */
type Given = Pick<NextStepAnswer, "id" | "outcomeId" | "at">

/** Later first: by `at`, then by `id`, as the phone's `standingAnswers` orders them. */
function later(a: Given, b: Given): boolean {
  return a.at === b.at ? a.id > b.id : a.at > b.at
}

/**
 * The answer that stands for each outcome: the newest by `at`, then `id`,
 * the same order the phone reads its log by, so the routine and the phone
 * agree on what I said last. The same answer shared in two files is one.
 */
export function standingAnswers<T extends Given>(
  answers: Iterable<T>
): ReadonlyMap<string, T> {
  const standing = new Map<string, T>()
  for (const answer of answers) {
    const held = standing.get(answer.outcomeId)
    if (held === undefined || later(answer, held)) {
      standing.set(answer.outcomeId, answer)
    }
  }
  return standing
}
