import { pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

import { OUTCOMES } from "./decisions"
import {
  EventIdSchema,
  FingerprintSchema,
  parseWith,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-outcome/1`: what the run's mail pass read of one reply to an
 * application (ROUTINE.md, "The mail pass"), put in the mailbox's `outcome` folder as
 * `outcome-<id>.json` (`outcomeFileName`). Home takes each one into the
 * application's record as one more `outcome` event, under `id`, so the same
 * message read twice is the same event (#3789).
 *
 * The routine, the mailbox Worker and home's mirror hold this one shape: the
 * Worker refuses any other key (`apps/mailbox/src/outcome-shapes.ts`), and home reads it in paulgsc/server's
 * jobs crate. `sample.outcome.json` is one to copy; the mailbox's tests put it.
 *
 * It carries no words of the email and no person's name: `note` is a short
 * neutral line the run writes itself (`OUTCOME_NOTES`).
 */

/** The longest note the run may write of a reply. */
export const MAX_OUTCOME_NOTE = 200

/** An instant in UTC to the second or finer, as the mailbox holds `sent` to. */
const SENT =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?Z$/

export const JobOutcomeSchema = z.strictObject({
  schema: z.literal("some-ui.job-outcome/1"),
  /** `mail-<Gmail message id>`: one message, one id, forever. */
  id: EventIdSchema,
  /** The application it answers, as the decisions file names it. */
  fingerprint: FingerprintSchema,
  outcome: z.enum(OUTCOMES),
  /** The message's sent day in America/Los_Angeles, as the phone dates an outcome. */
  on: z.iso.date(),
  /** When the message was sent, UTC. */
  sent: z.iso.datetime().regex(SENT),
  note: z.string().max(MAX_OUTCOME_NOTE),
})

export type JobOutcome = z.infer<typeof JobOutcomeSchema>

export function parseJobOutcome(raw: string): Parsed<JobOutcome> {
  return parseWith(JobOutcomeSchema, "a job outcome", raw)
}

/** The mailbox name of the outcome with `id`. */
export function outcomeFileName(id: string): string {
  return `outcome-${id}.json`
}

/**
 * The one note the run writes for each outcome it reads. Fixed, so the same
 * reply read on two runs is the same bytes (the mailbox answers the second
 * put `200`, and a changed one `409`), and so no word of the email can reach
 * the record. The run never reads `no-reply-30d` from mail: that is a
 * silence, which the phone offers on its own.
 */
export const OUTCOME_NOTES: Readonly<
  Record<(typeof OUTCOMES)[number], string>
> = {
  viewed: "Seen by the company, by email",
  reply: "A reply by email that waits on you",
  screen: "A screen or an assessment by email that waits on you",
  interview: "An interview asked for by email",
  offer: "An offer by email",
  rejected: "A rejection by email",
  "no-reply-30d": "No reply in 30 days",
}

/**
 * What is wrong with an outcome the run is about to put as `name`, beyond
 * its schema: a name that isn't its id's, a note that isn't its outcome's,
 * a day that isn't the sent instant's in America/Los_Angeles, or an outcome
 * mail can't say. Empty when it is ready.
 */
export function outcomeFindings(
  outcome: JobOutcome,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (name !== outcomeFileName(outcome.id)) {
    findings.push(`The file must be named ${outcomeFileName(outcome.id)}.`)
  }
  if (outcome.outcome === "no-reply-30d") {
    findings.push("An email can't say no reply came: leave it to the phone.")
  }
  if (outcome.note !== OUTCOME_NOTES[outcome.outcome]) {
    findings.push(
      `The note must be ${JSON.stringify(OUTCOME_NOTES[outcome.outcome])}.`
    )
  }
  if (outcome.on !== pacificDay(new Date(outcome.sent))) {
    findings.push(
      `on must be ${pacificDay(new Date(outcome.sent))}, the day it was sent in Pacific time.`
    )
  }
  return findings
}
