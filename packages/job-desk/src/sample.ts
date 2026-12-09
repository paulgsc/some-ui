import type { JobBrief } from "./brief"
import { JobBriefSchema } from "./brief"
import type { Digest } from "./digest"
import { DigestSchema } from "./digest"
import brief from "./sample.brief.json"
import sample from "./sample.digest.json"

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
