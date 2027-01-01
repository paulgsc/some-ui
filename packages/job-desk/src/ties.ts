import { z } from "zod"

import { AppliedPartSchema } from "./application"
import { mailboxFindings } from "./from-mail"
import {
  EventIdSchema,
  parseWith,
  sentDayFindings,
  SentSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-ties/1` (JC19, #4720, C3178): what ties one job email to
 * others, a member of the family of jobs events read from mail (`./mail`), in
 * the `outcome` folder as `<id>.json`. It is for `./graph`, which tells which
 * emails are one company's.
 *
 * `./tie-codes` makes each, for the mail check, while its switch is on. None
 * may be put while the home that runs doesn't take the kind: one that reaches
 * it is refused and never read again.
 *
 * Of the email it holds the job's name alone. Each thing two emails may share
 * is here as a code, the same for the same thing. C3179 says what a code
 * doesn't hide.
 *
 * Nothing waits on it and nothing trashes by it (`./trash`). An email that only
 * turns a job down, or says it was seen, gets none, so that nothing shown
 * comes from one (C1896; JG3).
 */
const TIES_SCHEMA = "some-ui.job-ties/1"

/** The first 16 of a SHA-256's lower-case hex digits. */
const CodeSchema = z.string().regex(/^[0-9a-f]{16}$/)

/**
 * How a value is cleaned before its code is made. Two codes are compared only
 * when made one way, so a new way is a new number here and never a changed
 * meaning of an old one.
 */
const CLEANED = 1

/** What two emails may share that says they go together. */
const TIE_KINDS = ["thread", "meeting", "link", "posting"] as const

/** The most one email gives. */
export const MAX_TIES = 12

export const JobTiesSchema = z.strictObject({
  schema: z.literal(TIES_SCHEMA),
  /** `ties-<Gmail message id>` (`TIES_ID`): one message, one file, the first kept standing. */
  id: EventIdSchema,
  /** The message's sent day in America/Los_Angeles. */
  on: z.iso.date(),
  /** When the message was sent, UTC. */
  sent: SentSchema,
  /** The job it names, as it names it; null when it names none. */
  role: AppliedPartSchema.nullable(),
  cleaned: z.literal(CLEANED),
  /** The sender's domain; null for a hiring system's, a board's or free mail's. */
  sender: z
    .strictObject({
      site: CodeSchema,
      /** Whether the domain reads like the company's name. */
      isLikeName: z.boolean(),
    })
    .nullable(),
  ties: z
    .array(z.strictObject({ is: z.enum(TIE_KINDS), code: CodeSchema }))
    .max(MAX_TIES),
})

export type JobTies = z.infer<typeof JobTiesSchema>

export function parseJobTies(raw: string): Parsed<JobTies> {
  return parseWith(JobTiesSchema, "what ties an email to others", raw)
}

/** `ties-<Gmail message id>`. */
const TIES_ID = /^ties-([0-9a-f]{1,32})$/

/** The Gmail message the ties with `id` are of, or null when it names none. */
export const tiedMessage = (id: string): string | null =>
  TIES_ID.exec(id)?.[1] ?? null

/** The mailbox name of the ties with `id`. */
export const tiesFileName = (id: string): string => `${id}.json`

/** What is wrong with the ties about to be put as `name`, beyond their schema. */
export function tiesFindings(
  file: JobTies,
  name: string
): ReadonlyArray<string> {
  const seen = new Set(file.ties.map(({ is, code }) => `${is} ${code}`))
  return [
    ...(TIES_ID.test(file.id)
      ? []
      : ["The id must be ties- and the Gmail message's id."]),
    ...(name === tiesFileName(file.id)
      ? []
      : [`The file must be named ${tiesFileName(file.id)}.`]),
    ...(seen.size === file.ties.length ? [] : ["Each tie is there once."]),
    ...sentDayFindings(file),
    ...mailboxFindings(file),
  ]
}
