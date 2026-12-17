import { z } from "zod"

import type { Board } from "./application"
import { BOARDS } from "./application"
import { OUTCOMES } from "./decisions"
import {
  EventIdSchema,
  FingerprintSchema,
  parseWith,
  sentDayFindings,
  SentSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-outcome/1`: what the mail pass (MAIL.md) read of one reply to an
 * application, one member of the family of jobs events read from mail
 * (`./mail`), put in the mailbox's `outcome` folder as
 * `outcome-<id>.json` (`outcomeFileName`). Home takes each one into the
 * application's record as one more `outcome` event, under `id`, so the same
 * message read twice is the same event (#3789).
 *
 * The routine, the mailbox Worker and home's mirror hold this one shape: the
 * Worker refuses any other key (`apps/mailbox/src/outcome-shapes.ts`), and home reads it in paulgsc/server's
 * jobs crate. `sample.outcome.json` is one to copy; the mailbox's tests put it.
 *
 * It carries no words of the email and no person's name: `note` is a short
 * neutral line the run writes itself (`OUTCOME_NOTES`, or for a board's
 * message notice the board's line in `BOARD_NOTICE_NOTES`).
 */

/** The longest note the run may write of a reply. */
export const MAX_OUTCOME_NOTE = 200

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
  sent: SentSchema,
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
 * The note a `reply` carries in place of `OUTCOME_NOTES`' when it is a job
 * board's notice that a company wrote to me there, its words behind the
 * board's login (MAIL.md step 5, JM1): which board, so the phone can badge
 * the reply with it (C2235). A closed table, matched exactly, that the pass
 * writes from and the phone reads by (`noticeBoardOf`); a board missing
 * here writes the usual note. Step 7 finds a kept notice to trash by the
 * same match (C2435), so a line is never reworded: a notice kept with the
 * old words would read as no board's (JM1).
 */
export const BOARD_NOTICE_NOTES: Readonly<Partial<Record<Board, string>>> = {
  indeed: "A message on Indeed that waits on you",
  linkedin: "A message on LinkedIn that waits on you",
}

/** The board whose message notice `note` is, or none. */
export function noticeBoardOf(note: string): Board | undefined {
  return BOARDS.find((board) => BOARD_NOTICE_NOTES[board] === note)
}

/**
 * Whether `note` is one the run may write for `outcome`: its own, or, for a
 * `reply`, a board's message notice's. Else the finding that says so.
 */
export function noteFindings(
  outcome: (typeof OUTCOMES)[number],
  note: string
): ReadonlyArray<string> {
  const own = OUTCOME_NOTES[outcome]
  if (note === own) return []
  if (outcome !== "reply") {
    return [`The note must be ${JSON.stringify(own)}.`]
  }
  if (noticeBoardOf(note) !== undefined) return []
  const boards = Object.values(BOARD_NOTICE_NOTES).map((said) =>
    JSON.stringify(said)
  )
  return [
    `The note must be ${JSON.stringify(own)}, or for a board's message notice its board's: ${boards.join(" or ")}.`,
  ]
}

/**
 * What is wrong with an outcome the run is about to put as `name`, beyond
 * its schema: a name that isn't its id's, a note that isn't its outcome's
 * (`noteFindings`),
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
  return [
    ...findings,
    ...noteFindings(outcome.outcome, outcome.note),
    ...sentDayFindings(outcome),
  ]
}
