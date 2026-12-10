import { assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import type { JobBrief } from "./brief"
import { stepOf } from "./brief"
import type { NextStepAnswer, NextStepReason } from "./next-step"
import { EventIdSchema, parseWith, type Parsed } from "./shared"

/**
 * A next step's course (JOBMAIL-ACT, #3789): one closed machine for every
 * step a reply asks of me, whatever its kind. The owner, 2026-12-10: "It's
 * literally the same, a small finite type state that we can know at compile
 * time."
 *
 *     owed ──(me)──▶ scheduled(on?) ──(me)──▶ done
 *       │──(me)──▶ done
 *       │──(me)──▶ declined(reason)        the mail pass then trashes the reply
 *       │──(mail, past its day)──▶ scheduled(on?) | done | lapsed
 *
 * What I say on the phone (`answered`, `./next-step`) always stands over
 * what the mail pass settles, in whatever order they come: a changed mind is
 * a later answer. The pass settles only a step still owed once its day has
 * passed (`stepsDue`, MAIL.md "Deadlines"), on two gates in the owner's
 * words: first, whether I marked it on the phone; then whether my mail shows
 * its side effect ("email reply confirming that I set up the appointment or
 * I did the assessment"). A booking or an invite is the step booked, a
 * "thanks for completing" is the step done, and nothing found is lapsed.
 */

export const STEP_SCHEMA = "some-ui.job-step/1"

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

export type JobStep = z.infer<typeof JobStepSchema>

export function parseJobStep(raw: string): Parsed<JobStep> {
  return parseWith(JobStepSchema, "a step settled from mail", raw)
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
  return findings
}

/** Who moved a step there. */
export type StepBy = "me" | "mail"

/** Where a step stands. */
export type StepState =
  | { readonly state: "owed" }
  | {
      readonly state: "scheduled"
      readonly on: string | null
      readonly by: StepBy
    }
  | { readonly state: "done"; readonly by: StepBy }
  | { readonly state: "declined"; readonly reason: NextStepReason }
  | { readonly state: "lapsed" }

/**
 * Where a step stands, from my standing answer and the pass's settlement,
 * either absent. Mine stands over the pass's; a retired `go` reads as
 * scheduled with no day (C1991).
 */
export function stepState(
  answer: NextStepAnswer | null,
  settled: JobStep | null
): StepState {
  if (answer !== null) {
    switch (answer.answer) {
      case "scheduled": {
        return { state: "scheduled", on: answer.on ?? null, by: "me" }
      }
      case "go": {
        return { state: "scheduled", on: null, by: "me" }
      }
      case "done": {
        return { state: "done", by: "me" }
      }
      case "no-go": {
        return { state: "declined", reason: answer.reason }
      }
      default: {
        return assertNever(answer)
      }
    }
  }
  if (settled === null) return { state: "owed" }
  switch (settled.settled) {
    case "scheduled": {
      return { state: "scheduled", on: settled.on ?? null, by: "mail" }
    }
    case "done": {
      return { state: "done", by: "mail" }
    }
    case "lapsed": {
      return { state: "lapsed" }
    }
    default: {
      return assertNever(settled)
    }
  }
}

/** `day` moved on by `n` days, as calendar days. */
function plusDays(day: string, n: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + n)
  return at.toISOString().slice(0, 10)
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
  return (
    stepOf(brief).by ?? plusDays(laDay(new Date(brief.written)), STEP_DUE_DAYS)
  )
}
