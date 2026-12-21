/**
 * What goes with a Rust Rounds ask (`./ask-shapes`, C2561) besides the ask
 * itself:
 *
 * - **The paste a `try` ask is about** (`prompt`, `some-ui.rust-paste/1`),
 *   put by home with the ask, named for the ask's stamp
 *   (`rust-<stamp>.paste.json`): the paste's line and its text as the phone
 *   kept it, so the routine reads a paste of a week still open, whose record
 *   `pnpm monday pull` doesn't have yet.
 * - **The routine's answer to an ask** (`brief`, `some-ui.rust-answer/1`),
 *   put by the routine last, once the ask is answered, named for the ask's
 *   stamp (`rust-answer-<stamp digits>.json`): which ask, when, and what came
 *   of it. Home's pass lists `brief` every time, so it learns the ask is
 *   answered and stops starting the routine for it (paulgsc/server#1584).
 *
 * - MB2: loosening either refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { askStampRefusal, stampedAt } from "./ask-shapes"
import { isInstant, isLine, shapeRefusal, WEEK_ID } from "./shape-checks"

/** The paste a `try` ask is about, named for the ask's stamp. */
export const RUST_PASTE_NAME = /^rust-\d{8}T\d{9}Z\.paste\.json$/

/** The routine's answer to an ask, named for the digits of the ask's stamp. */
export const RUST_ANSWER_NAME = /^rust-answer-(\d{8}T\d{9}Z)\.json$/

/** The longest paste, as the phone keeps it (`PASTE_MAX` in `@some-ui/rust-rounds`). */
const PASTE_MAX = 20_000

/** The longest note on an answer, in characters. */
const NOTE_MAX = 200

/** What came of an ask: a week revised (focus), commands listed (try), or no answer it could give. */
const OUTCOMES: ReadonlySet<unknown> = new Set(["folded", "listed", "refused"])

const PASTE_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "prompt",
  "ref",
  "text",
])

const ANSWER_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "prompt",
  "at",
  "outcome",
  "note",
])

const ONLY_PASTE = "a paste names its ask and its line, and is its text"

/** A paste's line, `<week>:PASTE:<at>`: a week's id and the instant it was begun. */
function isPasteLine(ref: unknown): boolean {
  if (typeof ref !== "string") return false
  const [week, at, ...more] = ref.split(":PASTE:")
  return (
    more.length === 0 &&
    week !== undefined &&
    WEEK_ID.test(week) &&
    at !== undefined &&
    isInstant(at)
  )
}
const ONLY_ANSWER = "an answer names its ask and what came of it, nothing more"

/**
 * README, "What a put must satisfy": the paste a `try` ask is about is the
 * ask's stamp, the paste's line and its text; nothing else.
 */
export function rustPasteRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    PASTE_KEYS,
    ONLY_PASTE,
    ONLY_PASTE,
    "Rust Rounds paste"
  )
  if (shape !== null) return shape
  const stamped = askStampRefusal(body, name, ".paste.json")
  if ("refusal" in stamped) return stamped.refusal
  if (!isPasteLine(body.ref)) {
    return "ref must be the paste's line, <week>:PASTE:<at>"
  }
  if (
    typeof body.text !== "string" ||
    body.text.trim() === "" ||
    body.text.length > PASTE_MAX
  ) {
    return "text must be the paste, 1 to 20000 characters"
  }
  return null
}

/**
 * README, "What a put must satisfy": the routine's answer to an ask is the
 * ask's stamp, when it answered, what came of it and, if it likes, a short
 * note; nothing else.
 */
export function rustAnswerRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    ANSWER_KEYS,
    ONLY_ANSWER,
    ONLY_ANSWER,
    "Rust Rounds answer"
  )
  if (shape !== null) return shape
  const digits = RUST_ANSWER_NAME.exec(name)?.[1] ?? ""
  if (typeof body.prompt !== "string" || body.prompt !== `rust-${digits}`) {
    return "prompt must be the ask's stamp, which the name carries"
  }
  if (stampedAt(body.prompt) === null) {
    return "prompt must be a moment on the calendar"
  }
  if (!isInstant(body.at)) return "at must be when the routine answered"
  if (!OUTCOMES.has(body.outcome)) {
    return "outcome must be folded, listed or refused"
  }
  if (body.note !== undefined && !isLine(body.note, NOTE_MAX)) {
    return "note must be one line of at most 200 characters"
  }
  return null
}
