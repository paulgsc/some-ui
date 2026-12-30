/**
 * The `brief` folder's next-step brief (JOBMAIL-STEP, #3789): the deck the
 * mail pass (`packages/job-desk/MAIL.md` step 8) writes when a reply asks the
 * owner for a next step, `some-ui.job-brief/4` (#4550: the exact request,
 * with one short excerpt of the email), `/3` (JOBMAIL-ACT: highlights,
 * lowlights, and how the step is done) or `/2` before it, for home to keep
 * and serve to the phone. `job-brief-<outcomeId>.json`, `-r2` and on for a correction,
 * so nothing is put over an earlier one. The `job-prep-` kind it once took
 * is retired with its pass, which never ran.
 *
 * The shape is `JobBriefSchema` in `@some-ui/job-desk`
 * (`packages/job-desk/src/brief.ts`), which this Worker does not import (it
 * has no workspace dependency, #2112). Like the interview week's, this check
 * is the name and the top level: the outcome it names, what the reply was
 * read as, a list of cards, and no key beyond the schema's. Home and the
 * phone read the cards whole.
 *
 * - MB2: loosening this refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { EVENT_ID, shapeRefusal } from "./shape-checks"

/** `job-brief-<outcomeId>.json`, `-r<n>` on from 2 for a correction. */
export const JOB_BRIEF_NAME =
  /^job-brief-[A-Za-z0-9_-]{1,64}?(?:-r(?:[2-9]|[1-9]\d+))?\.json$/

const KEYS = new Set([
  "schema",
  "outcomeId",
  "fingerprint",
  "outcome",
  "written",
  "sources",
  "company",
  "role",
  "cards",
])

/** `WAITING_OUTCOMES` in job-desk, word for word. */
const OUTCOMES: ReadonlySet<unknown> = new Set([
  "reply",
  "screen",
  "interview",
  "offer",
])

/** Whether `name` is the brief for `outcomeId`: its first, or `-r2` and on. */
function namesOutcome(name: string, stem: string): boolean {
  if (name === `${stem}.json`) return true
  return (
    name.startsWith(`${stem}-r`) &&
    /^(?:[2-9]|[1-9]\d+)\.json$/.test(name.slice(stem.length + 2))
  )
}

/**
 * README, "What a put must satisfy": a brief is for the outcome its name
 * carries, a reply that waits on the owner, a list of cards, and nothing
 * beyond the schema's keys.
 */
export function jobBriefRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    KEYS,
    "a job brief carries no audio",
    "a job brief names no Drive file",
    "job brief"
  )
  if (shape !== null) return shape
  if (typeof body.outcomeId !== "string" || !EVENT_ID.test(body.outcomeId)) {
    return "outcomeId must be the event id of the reply that waits"
  }
  if (!namesOutcome(name, `job-brief-${body.outcomeId}`)) {
    return "the name must carry the outcome's id"
  }
  if (!OUTCOMES.has(body.outcome)) {
    return "outcome must be one that waits on the owner"
  }
  if (!Array.isArray(body.cards) || body.cards.length === 0) {
    return "cards must be a list"
  }
  return null
}
