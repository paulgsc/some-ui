/**
 * The `brief` folder's two jobs-brief kinds (JOBMAIL-BRIEF, #3789): what the
 * brief routine (`packages/job-desk/BRIEF.md`) writes for a job that waits on
 * the owner, `some-ui.job-brief/1`, for home to keep and serve to the phone.
 * `job-brief-<outcomeId>.json` is the company and role researched on the
 * web; `job-prep-<outcomeId>.json` is a generic plan for the next step once
 * the owner said go. Either takes `-r2` and on for a correction, so nothing
 * is put over an earlier one.
 *
 * The shape is `JobBriefSchema` in `@some-ui/job-desk`
 * (`packages/job-desk/src/brief.ts`), which this Worker does not import (it
 * has no workspace dependency, #2112). Like the interview week's, this check
 * is the name and the top level: the kind the name says, the outcome it
 * names, the next step, and no key beyond the kind's. Home and the phone read
 * the cards whole.
 *
 * - MB2: loosening this refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { shapeRefusal } from "./shape-checks"

/** `job-brief-<outcomeId>.json`, `-r<n>` on from 2 for a correction. */
export const JOB_BRIEF_NAME =
  /^job-brief-[A-Za-z0-9_-]{1,64}?(?:-r(?:[2-9]|[1-9]\d+))?\.json$/
/** `job-prep-<outcomeId>.json`, `-r<n>` on from 2 for a correction. */
export const JOB_PREP_NAME =
  /^job-prep-[A-Za-z0-9_-]{1,64}?(?:-r(?:[2-9]|[1-9]\d+))?\.json$/

const COMMON = [
  "schema",
  "kind",
  "outcomeId",
  "fingerprint",
  "step",
  "written",
  "sources",
]

const KEYS = {
  brief: new Set([...COMMON, "company", "role", "cards"]),
  prep: new Set([...COMMON, "readiness", "steps"]),
} as const

/** `WAITING_OUTCOMES` in job-desk, word for word. */
const STEPS: ReadonlySet<unknown> = new Set([
  "reply",
  "screen",
  "interview",
  "offer",
])

/** `EventIdSchema` in job-desk. */
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/

/** Whether `name` is the kind's file for `outcomeId`: its first, or `-r2` and on. */
function namesOutcome(name: string, stem: string): boolean {
  if (name === `${stem}.json`) return true
  return (
    name.startsWith(`${stem}-r`) &&
    /^(?:[2-9]|[1-9]\d+)\.json$/.test(name.slice(stem.length + 2))
  )
}

/**
 * README, "What a put must satisfy": a brief or a prep is the kind its name
 * says, for the outcome its name carries, a next step that waits on the
 * owner, a list of cards or of steps, and nothing beyond its kind's keys.
 */
export const jobBriefRefusal =
  (kind: "brief" | "prep") =>
  (
    body: Readonly<Record<string, unknown>>,
    text: string,
    name: string
  ): string | null => {
    if (body.kind !== kind) return `kind must be ${JSON.stringify(kind)}`
    const what = kind === "brief" ? "job brief" : "prep plan"
    const shape = shapeRefusal(
      body,
      text,
      KEYS[kind],
      `a ${what} carries no audio`,
      `a ${what} names no Drive file`,
      what
    )
    if (shape !== null) return shape
    if (typeof body.outcomeId !== "string" || !EVENT_ID.test(body.outcomeId)) {
      return "outcomeId must be the event id of the outcome that waits"
    }
    if (!namesOutcome(name, `job-${kind}-${body.outcomeId}`)) {
      return "the name must carry the outcome's id"
    }
    if (!STEPS.has(body.step)) {
      return "step must be one that waits on the owner"
    }
    const list = kind === "brief" ? body.cards : body.steps
    if (!Array.isArray(list) || list.length === 0) {
      return kind === "brief" ? "cards must be a list" : "steps must be a list"
    }
    return null
  }
