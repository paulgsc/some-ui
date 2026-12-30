import { z } from "zod"

import {
  EventIdSchema,
  FingerprintSchema,
  parseWith,
  sentDayFindings,
  SentSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-going-on/1` (#4607, C3099): an employer wrote that my
 * application goes on, and asks nothing yet, one member of the family of jobs
 * events read from mail (`./mail`). Home takes it as a `going-on` event under
 * `id`, which that job's own page shows as a dated fact.
 *
 * It is no outcome: nothing waits on it, no answer names it and nothing
 * counts it. An older phone passes over a kind of event it doesn't know,
 * where an outcome it doesn't know would fail its whole read.
 *
 * Only of an application the record holds: one that could be two jobs' is
 * settled `unsure` and kept as nothing. It carries no word of the email, and
 * its message stays in the inbox (`./trash`).
 */
export const JobGoingOnSchema = z.strictObject({
  schema: z.literal("some-ui.job-going-on/1"),
  /** `mail-<Gmail message id>`, or the message's next one free (C3084). */
  id: EventIdSchema,
  /** The application that goes on, as the decisions file names it. */
  fingerprint: FingerprintSchema,
  /** The message's sent day in America/Los_Angeles. */
  on: z.iso.date(),
  /** When the message was sent, UTC. */
  sent: SentSchema,
})

export type JobGoingOn = z.infer<typeof JobGoingOnSchema>

export function parseJobGoingOn(raw: string): Parsed<JobGoingOn> {
  return parseWith(JobGoingOnSchema, "news that an application goes on", raw)
}

/** The mailbox name of the news with `id`. */
export const goingOnFileName = (id: string): string => `going-on-${id}.json`

/** What is wrong with the news about to be put as `name`, beyond its schema. */
export const goingOnFindings = (
  news: JobGoingOn,
  name: string
): ReadonlyArray<string> => [
  ...(name === goingOnFileName(news.id)
    ? []
    : [`The file must be named ${goingOnFileName(news.id)}.`]),
  ...sentDayFindings(news),
]
