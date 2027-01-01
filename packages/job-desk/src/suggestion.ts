import { z } from "zod"

import { AppliedPartSchema, BOARDS } from "./application"
import { parseWith, sentDayFindings, SentSchema, type Parsed } from "./shared"

/**
 * `some-ui.job-suggestion/1` (#4721, JC20): a job a board suggested to me by
 * email, which I didn't apply to, one member of the family of jobs events read
 * from mail (`./mail`). Home takes it as a `suggested` event under `id`, and
 * the daily run reads the posting where it may (`./suggested`) and answers it
 * as it answers a scout.
 *
 * It carries the job as the email names it, and no other word of the email:
 * no link, since a board's are tracked, and nothing of who sent it. One email
 * names several jobs, each a file of its own.
 */

const SUM = String.raw`\$\d{1,3}(?:,?\d{3})*(?:\.\d{1,2})?[KkMm]?`
const UNIT = String.raw`(?:\/(?:hr|hour|day|wk|week|mo|month|yr|year)| (?:an?|per) (?:hour|day|week|month|year))`
/**
 * The pay as the email gives it, a sum or a range and what it is for. A closed
 * pattern, not a line of text, so no other word of the email fits in it.
 */
const SUGGESTED_PAY = new RegExp(
  String.raw`^(?:(?:From|Up to) )?${SUM}${UNIT}?(?:(?: ?[-–—] ?| to )${SUM}${UNIT}?)?$`
)

/** `mail-` and the Gmail message's id, as `./ask-id` reads it: no word fits in one. */
const SUGGESTION_ID = /^mail-[0-9a-f]{1,32}(?:-a[2-9])?$/

export const JobSuggestionSchema = z.strictObject({
  schema: z.literal("some-ui.job-suggestion/1"),
  /** `mail-<Gmail message id>`, then `-a2` to `-a9` for the email's others (C3084). */
  id: z.string().regex(SUGGESTION_ID),
  company: AppliedPartSchema,
  title: AppliedPartSchema,
  /** The place, or `NOT_STATED`. */
  location: AppliedPartSchema,
  /** Null when the email gives none. */
  pay: z.string().max(60).regex(SUGGESTED_PAY).nullable(),
  board: z.enum(BOARDS),
  /** The day it was sent, in America/Los_Angeles: its age counts from here. */
  on: z.iso.date(),
  /** When it was sent, UTC. */
  sent: SentSchema,
})

export type JobSuggestion = z.infer<typeof JobSuggestionSchema>

export function parseJobSuggestion(raw: string): Parsed<JobSuggestion> {
  return parseWith(JobSuggestionSchema, "a suggested job", raw)
}

/** The mailbox name of the suggestion with `id`. */
export const suggestionFileName = (id: string): string =>
  `suggestion-${id}.json`

/** What is wrong with a suggestion about to be put as `name`, beyond its schema. */
export const suggestionFindings = (
  job: JobSuggestion,
  name: string
): ReadonlyArray<string> => [
  ...(name === suggestionFileName(job.id)
    ? []
    : [`The file must be named ${suggestionFileName(job.id)}.`]),
  ...sentDayFindings(job),
]
