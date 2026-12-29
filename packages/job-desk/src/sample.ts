import type { JobBrief } from "./brief"
import { BRIEF_SCHEMA_4, JobBriefSchema } from "./brief"
import type { Digest } from "./digest"
import { DigestSchema } from "./digest"
import type { MailEvent } from "./mail"
import { MailEventSchema } from "./mail"
import brief from "./sample.brief.json"
import sample from "./sample.digest.json"
import requests from "./sample.requests.json"

/**
 * A complete digest on made-up postings: the template a run copies, and what
 * the web builds show a viewer of the Jobs wing. Its tests hold it to every
 * rule the checker knows. Its own entry (`@some-ui/job-desk/sample`), so only
 * what reads it carries it.
 */
export function sampleDigest(): Digest {
  return DigestSchema.parse(sample)
}

/**
 * A next step's brief on a made-up company: what tests read, and what the
 * web builds show a viewer of a job that waits (JOBMAIL-STEP).
 */
export function sampleBrief(): JobBrief {
  return JobBriefSchema.parse(brief)
}

/** An ask read from one fictional message: its mail event, and its deck's `/4` file. */
export type SampleRequest = {
  /** Which message of the fictional inbox it is (#4550). */
  readonly message: string
  readonly event: MailEvent
  readonly brief: JobBrief
}

/**
 * The fictional inbox's asks as `/4` decks, each with the mail event it came
 * as: every fact its own message's, over `sampleBrief`'s research.
 * `sample.requests.json` keeps what differs, so home's tests read one file.
 */
export function sampleRequests(): ReadonlyArray<SampleRequest> {
  const { sources, cards } = sampleBrief()
  const [, ...research] = cards
  return requests.map(
    ({ message, event, company, role, request, applied }) => ({
      message,
      event: MailEventSchema.parse(event),
      brief: JobBriefSchema.parse({
        schema: BRIEF_SCHEMA_4,
        outcomeId: event.id,
        fingerprint: event.fingerprint ?? null,
        outcome: event.outcome,
        written: event.sent,
        sources,
        company,
        role,
        cards: [request, applied, ...research],
      }),
    })
  )
}
