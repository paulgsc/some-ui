import type { Brief, Prep } from "./brief"
import { JobBriefSchema } from "./brief"
import type { Digest } from "./digest"
import { DigestSchema } from "./digest"
import brief from "./sample.brief.json"
import sample from "./sample.digest.json"
import prep from "./sample.prep.json"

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
 * A brief and its prep plan on a made-up company: what tests read, and what
 * the web builds show a viewer of a job that waits (JOBMAIL-BRIEF).
 */
export function sampleBrief(): Brief {
  const parsed = JobBriefSchema.parse(brief)
  if (parsed.kind !== "brief") throw new Error("the sample brief is a prep")
  return parsed
}

export function samplePrep(): Prep {
  const parsed = JobBriefSchema.parse(prep)
  if (parsed.kind !== "prep") throw new Error("the sample prep is a brief")
  return parsed
}
