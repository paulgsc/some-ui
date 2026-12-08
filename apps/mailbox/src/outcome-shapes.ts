/**
 * The `outcome` folder's kind (README, "What a put must satisfy"): what the
 * jobs mail pass (`packages/job-desk/MAIL.md`) read of one reply to an application,
 * `some-ui.job-outcome/1`, which the routine puts and home takes into the
 * application's record as one more outcome (#3789).
 *
 * The shape is `JobOutcomeSchema` in `@some-ui/job-desk`
 * (`packages/job-desk/src/outcome.ts`), which this Worker does not import
 * (it has no workspace dependency, #2112); it holds the same keys and the
 * same words, and `__tests__/core.test.ts` puts job-desk's own sample. Every
 * kind's scan (`shapeRefusal`) also refuses a Drive link, a `data:` URI or a
 * long encoded run anywhere in the text, which the schema does not: the
 * run's fixed notes and a posting's fingerprint carry none.
 *
 * - MB2: loosening this refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { isCalendarDay, shapeRefusal } from "./shape-checks"

/** `outcome-<id>.json`, the id the body carries. */
export const OUTCOME_NAME = /^outcome-[A-Za-z0-9_-]{1,64}\.json$/

const OUTCOME_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "fingerprint",
  "outcome",
  "on",
  "sent",
  "note",
])

/** `OUTCOMES` in `@some-ui/job-desk`'s `decisions.ts`, word for word. */
const OUTCOMES: ReadonlySet<unknown> = new Set([
  "viewed",
  "reply",
  "screen",
  "interview",
  "offer",
  "rejected",
  "no-reply-30d",
])

/** `EventIdSchema` in job-desk: the phone's and home's id for an event. */
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/
/** `FingerprintSchema` in job-desk. */
const FINGERPRINT = /^[^|]+\|[^|]+\|[^|]+$/
/** `SENT` in job-desk: an instant in UTC, to the second or finer. */
const SENT =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?Z$/
/** `MAX_OUTCOME_NOTE` in job-desk, counted as JavaScript counts a string. */
const MAX_NOTE = 200

/**
 * README, "What a put must satisfy": an outcome read from a reply is its
 * id, the application's fingerprint, one of the record's outcomes, the day
 * and instant the reply was sent, and a short note, and nothing else: no
 * words of the email.
 */
export function outcomeRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    OUTCOME_KEYS,
    "an outcome carries no audio",
    "an outcome names no Drive file",
    "job outcome"
  )
  if (shape !== null) return shape
  if (typeof body.id !== "string" || !EVENT_ID.test(body.id)) {
    return "id must be the outcome's event id"
  }
  if (name !== `outcome-${body.id}.json`) {
    return "the name must carry the outcome's id"
  }
  if (
    typeof body.fingerprint !== "string" ||
    !FINGERPRINT.test(body.fingerprint)
  ) {
    return "fingerprint must name the application"
  }
  if (!OUTCOMES.has(body.outcome)) {
    return "outcome must be one the record holds"
  }
  if (!isCalendarDay(body.on)) {
    return "on must be the day the reply was sent"
  }
  if (
    typeof body.sent !== "string" ||
    !SENT.test(body.sent) ||
    !isCalendarDay(body.sent.slice(0, 10))
  ) {
    return "sent must be when the reply was sent, in UTC"
  }
  if (typeof body.note !== "string" || body.note.length > MAX_NOTE) {
    return `note must be at most ${String(MAX_NOTE)} characters`
  }
  return null
}
