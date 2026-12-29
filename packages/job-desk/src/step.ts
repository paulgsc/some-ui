import type { OwnerAnswer, TaskSignal, TaskState } from "@some-ui/core-utils"
import { assertNever, taskDueDay, taskState } from "@some-ui/core-utils"
import { z } from "zod"

import type { StepAnswer } from "./applications"
import type { JobBrief } from "./brief"
import { stepOf } from "./brief"
import type { NextStepAnswer, NextStepReason } from "./next-step"
import { MEETING_MODES, PlaceSchema, whenFindings, WhenSchema } from "./request"
import {
  EventIdSchema,
  HttpsUrlSchema,
  MAX_URL,
  parseWith,
  type Parsed,
} from "./shared"

/**
 * A next step's course (JOBMAIL-ACT, #3789): jobs' member of the owed task
 * (`@some-ui/core-utils`, `owed-task`, #3826), the generic node every "it
 * arrives, I act on it in the app, it is reconciled later" flow shares. The
 * owner, 2026-12-10: "It's literally the same, a small finite type state
 * that we can know at compile time." Jobs supplies its kinds
 * (`NEXT_STEP_KINDS`), its answers (`./next-step`), its policy for a step
 * with no day (`STEP_DUE_DAYS`), and my mail as the outside signal: this
 * file's `some-ui.job-step/1`. A no-go also has the mail pass trash the
 * reply.
 *
 * What I say on the phone (`answered`, `./next-step`) always stands over
 * what the mail pass settles, in whatever order they come: a changed mind is
 * a later answer. The pass rules on a step only once its day has passed
 * and it is still owed (`stepWork`'s `due`, MAIL.md "Deadlines"), on two
 * gates in the owner's
 * words: first, whether I marked it on the phone; then whether my mail shows
 * its side effect ("email reply confirming that I set up the appointment or
 * I did the assessment"). A booking or an invite is the step booked, a
 * "thanks for completing" is the step done, and nothing found is lapsed.
 * Before then, and on a step I scheduled, a booking's confirmation is
 * evidence too, settling it as booked (`stepWork`'s `booked`, #3843), so
 * it never reads as a new step.
 */

export const STEP_SCHEMA = "some-ui.job-step/1"
/** A booking with what its confirmation says of it (#4550). */
export const STEP_SCHEMA_2 = "some-ui.job-step/2"

/**
 * Policy (C771): how many days after its deck a step that names no day
 * falls due, so a step with no deadline still settles.
 */
export const STEP_DUE_DAYS = 14

/** What in my mail shows the step was booked. */
const BOOKED_EVIDENCE = ["booking", "invite"] as const

const settledBase = {
  schema: z.literal(STEP_SCHEMA),
  /** `step-<outcomeId>`: one step, one settlement, forever. */
  id: EventIdSchema,
  /** The reply whose step it settles. */
  outcomeId: EventIdSchema,
  /** The day it fell due (`dueDay`), in America/Los_Angeles. */
  due: z.iso.date(),
}

/**
 * `some-ui.job-step/1`: what the mail pass found of a step I left owed past
 * its day, one member of the family of jobs events read from mail
 * (`./mail`), put in the `outcome` folder as `step-<outcomeId>.json`. Home
 * takes it as a `step-settled` event. It carries no word of any email: only
 * what was found, from closed sets.
 */
export const JobStepSchema = z.discriminatedUnion("settled", [
  z.strictObject({
    ...settledBase,
    settled: z.literal("scheduled"),
    /** The day it is booked for, when the mail says. */
    on: z.iso.date().optional(),
    evidence: z.enum(BOOKED_EVIDENCE),
  }),
  z.strictObject({
    ...settledBase,
    settled: z.literal("done"),
    evidence: z.literal("completed"),
  }),
  z.strictObject({ ...settledBase, settled: z.literal("lapsed") }),
])

/**
 * What a confirmation says of a booking, each null when it doesn't: when, how
 * and where they meet me, and the link that joins it.
 */
export const BookingSchema = z.strictObject({
  at: WhenSchema.nullable(),
  mode: z.enum(MEETING_MODES).nullable(),
  join: HttpsUrlSchema.max(MAX_URL).nullable(),
  place: PlaceSchema.nullable(),
})

export type Booking = z.infer<typeof BookingSchema>

/**
 * `some-ui.job-step/2` (#4550): a step booked, as `/1`'s `scheduled` is, with
 * the booking its confirmation gives in place of `/1`'s one day. A done and a
 * lapse have nothing more to say, so they stay `/1`, which reads for good.
 */
export const JobStepSchema2 = z.strictObject({
  ...settledBase,
  schema: z.literal(STEP_SCHEMA_2),
  settled: z.literal("scheduled"),
  evidence: z.enum(BOOKED_EVIDENCE),
  booking: BookingSchema,
})

export type JobStep =
  | z.infer<typeof JobStepSchema>
  | z.infer<typeof JobStepSchema2>

/** What mail settled of each step in the `outcome` folder, by its reply's id: the first stands, as home keeps it. */
export function settledIn(
  mail: ReadonlyArray<{ readonly schema: string } | JobStep>
): ReadonlyMap<string, JobStep> {
  const settled = new Map<string, JobStep>()
  for (const e of mail) {
    if (isStep(e) && !settled.has(e.outcomeId)) settled.set(e.outcomeId, e)
  }
  return settled
}

const isStep = (e: { readonly schema: string }): e is JobStep =>
  e.schema === STEP_SCHEMA || e.schema === STEP_SCHEMA_2

export function parseJobStep(raw: string): Parsed<JobStep> {
  return parseWith(
    z.union([JobStepSchema, JobStepSchema2]),
    "a step settled from mail",
    raw
  )
}

/** The id and mailbox name of the settlement of `outcomeId`'s step. */
export const stepId = (outcomeId: string): string => `step-${outcomeId}`
export const stepFileName = (outcomeId: string): string =>
  `${stepId(outcomeId)}.json`

/** What is wrong with a settlement about to be put as `name`, beyond its schema. */
export function stepFindings(
  step: JobStep,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (step.id !== stepId(step.outcomeId)) {
    findings.push(`The id must be ${stepId(step.outcomeId)}.`)
  }
  if (name !== stepFileName(step.outcomeId)) {
    findings.push(`The file must be named ${stepFileName(step.outcomeId)}.`)
  }
  if (step.schema === STEP_SCHEMA_2 && step.booking.at !== null) {
    findings.push(...whenFindings(step.booking.at))
  }
  return findings
}

/**
 * Where a step stands: an owed task's state (`@some-ui/core-utils`,
 * `owed-task`), whose outside signal is my mail and whose reason to decline
 * is a no-go's.
 */
export type StepState = TaskState<NextStepReason>

/** A standing answer, with a no-go's reason where it is known. */
type Answer = StepAnswer & { readonly reason?: NextStepReason }

/** A standing answer in the node's terms: a no-go declines, and a retired `go` is scheduled with no day (C1991). */
function ownerOf(answer: Answer): OwnerAnswer<NextStepReason | null> {
  switch (answer.answer) {
    case "scheduled": {
      return answer.on === undefined || answer.on === null
        ? { answer: "scheduled" }
        : { answer: "scheduled", on: answer.on }
    }
    case "go": {
      return { answer: "scheduled" }
    }
    case "done": {
      return { answer: "done" }
    }
    case "no-go": {
      return { answer: "declined", reason: answer.reason ?? null }
    }
    default: {
      return assertNever(answer.answer)
    }
  }
}

/** A settlement in the node's terms: a /2 booking's day is its own. */
function signalOf(step: JobStep): TaskSignal {
  if (step.schema === STEP_SCHEMA) return step
  const { at } = step.booking
  return at === null
    ? { settled: "scheduled" }
    : { settled: "scheduled", on: at.day }
}

/**
 * Where a step stands, from my standing answer and the pass's settlement,
 * either absent: `taskState`, with mine over my mail's.
 */
export function stepState(
  answer: NextStepAnswer | null,
  settled: JobStep | null
): StepState
/** From `applicationsOf`, which carries no reason for a no-go (`./applications`). */
export function stepState(
  answer: StepAnswer | null,
  settled: JobStep | null
): TaskState<NextStepReason | null>
export function stepState(
  answer: Answer | null,
  settled: JobStep | null
): TaskState<NextStepReason | null> {
  return taskState(
    answer === null ? null : ownerOf(answer),
    settled === null ? null : signalOf(settled)
  )
}

/** The calendar day of `instant` in America/Los_Angeles. */
export function laDay(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant)
}

/**
 * The day a deck's step falls due: the day they named, else
 * `STEP_DUE_DAYS` after the deck was written.
 */
export function dueDay(brief: JobBrief): string {
  return taskDueDay(
    stepOf(brief).by,
    laDay(new Date(brief.written)),
    STEP_DUE_DAYS
  )
}
