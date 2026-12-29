import { z } from "zod"

import { AppliedPartSchema } from "./application"
import type { OUTCOMES } from "./decisions"
import { MAX_OUTCOME_NOTE, noteFindings } from "./outcome"
import {
  EventIdSchema,
  parseWith,
  sentDayFindings,
  SentSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-waiting/1`: a reply the mail pass (MAIL.md) read that waits
 * on the owner (a question, a screen, an interview, an offer) but answers no
 * application it can name, one member of the family of jobs events read from
 * mail (`./mail`; C1942). Home takes it into the record as a `mail-waiting`
 * event under `id`, and the phone says a reply from the company waits in
 * the inbox. Its message stays in the inbox, never trashed.
 *
 * Never a rejection or a viewed: an unmatched rejection is left in the inbox
 * untouched, unread by anyone (C1896), and a viewed asks nothing. It names
 * only the company, as the reply's sender or text gives it: no title the
 * pass would be guessing, no words of the email, no person's name.
 */

/** What a reply that waits on the owner can say. */
export const WAITING_OUTCOMES = [
  "reply",
  "screen",
  "interview",
  "offer",
] as const

export type WaitingOutcome = (typeof WAITING_OUTCOMES)[number]

/**
 * Whether an outcome ends every ask of its application that came before it:
 * a rejection, or no reply in thirty days. No ask ends another (C3078): each
 * stays open until it is answered, settled from mail or taken back. The
 * phone's course and the mail pass both read it here.
 */
export function endsAsks(outcome: (typeof OUTCOMES)[number]): boolean {
  return outcome === "rejected" || outcome === "no-reply-30d"
}

export const JobWaitingSchema = z.strictObject({
  schema: z.literal("some-ui.job-waiting/1"),
  /** `mail-<Gmail message id>`: one message, one event, forever. */
  id: EventIdSchema,
  company: AppliedPartSchema,
  outcome: z.enum(WAITING_OUTCOMES),
  /** The reply's sent day in America/Los_Angeles. */
  on: z.iso.date(),
  /** When the reply was sent, UTC. */
  sent: SentSchema,
  note: z.string().max(MAX_OUTCOME_NOTE),
})

export type JobWaiting = z.infer<typeof JobWaitingSchema>

export function parseJobWaiting(raw: string): Parsed<JobWaiting> {
  return parseWith(JobWaitingSchema, "a reply that waits", raw)
}

/** The mailbox name of the reply that waits with `id`. */
export function waitingFileName(id: string): string {
  return `waiting-${id}.json`
}

/**
 * What is wrong with a reply that waits, about to be put as `name`, beyond
 * its schema: a name that isn't its id's, a note that isn't its outcome's
 * (`noteFindings`, the same words a matched reply carries), or a day that
 * isn't the sent instant's in America/Los_Angeles. Empty when it is ready.
 */
export function waitingFindings(
  waiting: JobWaiting,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (name !== waitingFileName(waiting.id)) {
    findings.push(`The file must be named ${waitingFileName(waiting.id)}.`)
  }
  return [
    ...findings,
    ...noteFindings(waiting.outcome, waiting.note),
    ...sentDayFindings(waiting),
  ]
}
