import { z } from "zod"

import { fingerprint } from "./fingerprint"
import {
  EventIdSchema,
  FingerprintSchema,
  parseWith,
  sentDayFindings,
  SentSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-application/1`: an application the mail pass (MAIL.md) read
 * from a board's confirmation email, one member of the family of jobs events
 * read from mail (`./mail`). It records an application the phone never saw,
 * such as one sent through Indeed, whose postings the run can't open, so the
 * owner does no data entry for it (#3789, the owner, 2026-12-09). Home takes
 * it into the record as an `applied` event under `id`, and a later reply is
 * matched to it as to a pick taken on the phone.
 *
 * It carries the posting as the confirmation names it (company, title,
 * place, board), the facts a digest already carries, and no words of the
 * email and no person's name. `fingerprint` is those three parts'
 * `fingerprint()`, so a reply finds it as it finds a pick.
 */

/** The longest company, title or place an application read from mail carries. */
export const MAX_APPLIED_PART = 200

/**
 * Where the application was sent, as its confirmation says (C1944): a closed
 * list, so the phone can say it and a later reach can count by it. A board
 * that isn't listed is `other`.
 */
export const BOARDS = [
  "indeed",
  "linkedin",
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "other",
] as const

export type Board = (typeof BOARDS)[number]

/**
 * What an application read from mail carries for a part its confirmation
 * doesn't name: a place, or, from a hiring system's "Thank you for applying
 * to Acme", the role (MAIL.md step 3). The same words for both, so the phone
 * and home show it as written, and step 2 joins no other record to a
 * role-less one by its title.
 */
export const NOT_STATED = "Not stated"

/**
 * Each job board's own page of my messages there, at its plain address,
 * with no token and no tracking (C2232). A board's notice that a company
 * wrote to me links the message through its click tracking, a run of
 * encoded bytes the mailbox refuses, so a deck's "Do it" for that notice
 * opens this page instead (MAIL.md step 5). A board missing here has no
 * page the pass may link, and the step has none.
 */
export const BOARD_MESSAGES: Readonly<Partial<Record<Board, string>>> = {
  indeed: "https://messages.indeed.com/",
  linkedin: "https://www.linkedin.com/messaging/",
}

/** The one note an application read from mail carries, so a re-read is the same bytes. */
export const APPLIED_NOTE = "Applied, by email"

/**
 * A line of text as the Worker's `isLine` and home hold it: 1 to `max`
 * characters, no control character, and no Unicode White_Space at either
 * end (as Rust's `str::trim` takes it, so U+FEFF is not space). Taken as
 * written, never trimmed into other bytes than the file's. Each field states
 * its bound once, here, so no chained `.max` hides a tighter one.
 */
export function lineOf(max: number): z.ZodString {
  return z
    .string()
    .max(max)
    .regex(
      // oxlint-disable-next-line no-control-regex -- the point is to refuse control characters, as the Worker's `isLine` does
      /^(?!\p{White_Space})(?![\s\S]*\p{White_Space}$)[^\u0000-\u001f\u007f-\u009f]+$/u
    )
}

/** A part of the posting as the confirmation names it: a line of at most `MAX_APPLIED_PART`. */
export const AppliedPartSchema = lineOf(MAX_APPLIED_PART)

export const JobApplicationSchema = z.strictObject({
  schema: z.literal("some-ui.job-application/1"),
  /** `mail-<Gmail message id>`: one message, one event, forever. */
  id: EventIdSchema,
  /** `fingerprint(company, title, location)`. */
  fingerprint: FingerprintSchema,
  company: AppliedPartSchema,
  title: AppliedPartSchema,
  location: AppliedPartSchema,
  board: z.enum(BOARDS),
  /** The day it was sent, the confirmation's, in America/Los_Angeles. */
  on: z.iso.date(),
  /** When the confirmation was sent, UTC. */
  sent: SentSchema,
  note: z.literal(APPLIED_NOTE),
})

export type JobApplication = z.infer<typeof JobApplicationSchema>

export function parseJobApplication(raw: string): Parsed<JobApplication> {
  return parseWith(JobApplicationSchema, "a job application", raw)
}

/** The mailbox name of the application read from mail with `id`. */
export function applicationFileName(id: string): string {
  return `applied-${id}.json`
}

/**
 * What is wrong with an application the pass is about to put as `name`,
 * beyond its schema: a name that isn't its id's, a fingerprint that isn't
 * its posting's, or a day that isn't the sent instant's in
 * America/Los_Angeles. Empty when it is ready.
 */
export function applicationFindings(
  application: JobApplication,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (name !== applicationFileName(application.id)) {
    findings.push(
      `The file must be named ${applicationFileName(application.id)}.`
    )
  }
  const expected = fingerprint(application)
  if (application.fingerprint !== expected) {
    findings.push(`The fingerprint must be ${JSON.stringify(expected)}.`)
  }
  return [...findings, ...sentDayFindings(application)]
}
