import type { OwnerAnswer, TaskSignal, TaskState } from "@some-ui/core-utils"
import { assertNever, taskDueDay, taskState } from "@some-ui/core-utils"
import { z } from "zod"

import type { StepAnswer } from "./applications"
import type { JobBooking } from "./booking"
import { BOOKING_SCHEMA, standingBooking } from "./booking"
import type { AskSent, JobBrief } from "./brief"
import { BRIEF_SCHEMA_4, stepOf } from "./brief"
import type { MailEvent } from "./mail"
import type { NextStepAnswer, NextStepReason } from "./next-step"
import { EventIdSchema, parseWith, type Parsed } from "./shared"
import { ownDay } from "./when"

/**
 * A next step's course (JOBMAIL-ACT, #3789): jobs' member of the owed task
 * (`@some-ui/core-utils`, `owed-task`, #3826), the generic node every "it
 * arrives, I act on it in the app, it is reconciled later" flow shares. The
 * owner, 2026-12-10: "It's literally the same, a small finite type state
 * that we can know at compile time." Jobs supplies its kinds
 * (`NEXT_STEP_KINDS`), its answers (`./next-step`), its policy for a step
 * with no day (`STEP_DUE_DAYS`), and my mail as the outside signal: this
 * file's `some-ui.job-step/1`. The mail pass trashes the reply once
 * its step waits on me no more (`./over`).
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

/**
 * Policy (C771): how many days after its deck a step that names no day
 * falls due, for a deck before /4. The exact request's never does (C3092):
 * no deadline they gave has passed.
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

/** A settlement in the node's terms: a booking's day is my own day it falls on (`ownDay`). */
function signalOf(settled: Settlement): TaskSignal {
  if (settled.schema === STEP_SCHEMA) return settled
  if (settled.says === "cancelled") return { settled: "cancelled" }
  const { at } = settled.appointment
  return at === null
    ? { settled: "scheduled" }
    : { settled: "scheduled", on: ownDay(at) }
}

/**
 * Where a step stands, from my standing answer and the pass's settlement,
 * either absent: `taskState`, with mine over my mail's.
 */
export function stepState(
  answer: NextStepAnswer | null,
  settled: Settlement | null
): StepState
/** From `applicationsOf`, which carries no reason for a no-go (`./applications`). */
export function stepState(
  answer: StepAnswer | null,
  settled: Settlement | null
): TaskState<NextStepReason | null>
export function stepState(
  answer: Answer | null,
  settled: Settlement | null
): TaskState<NextStepReason | null> {
  return taskState(
    answer === null ? null : ownerOf(answer),
    settled === null ? null : signalOf(settled)
  )
}

/** What mail says of a step: how it settled it, or what stands of its appointment. */
export type Settlement = JobStep | JobBooking

/**
 * What stands of each step mail speaks of, by its reply's id: its newest
 * booking (`standingBooking`), but for a step mail showed done, which no
 * booking undoes; with neither, its first settlement, as home keeps it.
 */
export function settledIn(
  mail: ReadonlyArray<MailEvent>
): ReadonlyMap<string, Settlement> {
  const standing = new Map<string, Settlement>()
  const bookings = new Map<string, Array<JobBooking>>()
  for (const e of mail) {
    if (e.schema === STEP_SCHEMA && !standing.has(e.outcomeId))
      standing.set(e.outcomeId, e)
    if (e.schema === BOOKING_SCHEMA)
      bookings.set(e.outcomeId, [...(bookings.get(e.outcomeId) ?? []), e])
  }
  for (const [outcomeId, of] of bookings) {
    const step = standing.get(outcomeId)
    const newest = standingBooking(of)
    const done = step !== undefined && signalOf(step).settled === "done"
    if (newest !== null && !done) standing.set(outcomeId, newest)
  }
  return standing
}

/**
 * The asks a later one took the place of (`replaced`) that are over: all but
 * one that I said I booked, or my mail booked, after the later was sent. That
 * booking stands, and so does its being called off, so neither goes without a
 * word. A `job-step/1` file carries no time, so it keeps none: the check that
 * writes `replaces` writes bookings.
 */
export function movedOn(
  replaced: ReadonlyMap<string, string>,
  asks: ReadonlyMap<string, AskSent>,
  answers: ReadonlyMap<
    string,
    { readonly answer: string; readonly at: string }
  >,
  mail: ReadonlyArray<MailEvent>
): ReadonlySet<string> {
  return new Set(
    [...replaced].flatMap(([id, by]) => {
      const since = Date.parse(asks.get(by)?.sent ?? "")
      const answer = answers.get(id)
      const said = [
        ...(answer?.answer === "scheduled" || answer?.answer === "go"
          ? [answer.at]
          : []),
        ...mail.flatMap((e) =>
          e.schema === BOOKING_SCHEMA &&
          e.outcomeId === id &&
          e.says !== "cancelled"
            ? [e.sent]
            : []
        ),
      ]
      return said.some((when) => Date.parse(when) > since) ? [] : [id]
    })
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
 * The day a deck's step falls due: the last day they named that something can
 * still come of it (`until`), else `STEP_DUE_DAYS` after a deck before /4 was
 * written, and never for the exact request (C3092).
 */
export function dueDay(brief: JobBrief): string | null {
  const { until } = stepOf(brief)
  if (until === null && brief.schema === BRIEF_SCHEMA_4) return null
  return taskDueDay(until, laDay(new Date(brief.written)), STEP_DUE_DAYS)
}
