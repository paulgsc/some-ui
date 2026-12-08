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
 * neutral line the run writes itself ("A rejection after the application").
 */

/** The longest note the run may write of a reply. */
export const MAX_OUTCOME_NOTE = 200

/** An instant in UTC to the second or finer, as the mailbox holds `sent` to. */
const SENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/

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
