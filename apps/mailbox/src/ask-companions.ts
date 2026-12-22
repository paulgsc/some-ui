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
 *   of it, with the reply itself when the ask was a reflection's (RR40). Home's pass lists `brief` every time, so it learns the ask is
 *   answered and stops starting the routine for it (paulgsc/server#1584).
 *
 * - MB2: loosening either refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { askStampRefusal, stampedAt } from "./ask-shapes"
import {
  isInstant,
  isLine,
  LINE_BREAK,
  shapeRefusal,
  WEEK_ID,
} from "./shape-checks"

/** The paste a `try` ask is about, named for the ask's stamp. */
export const RUST_PASTE_NAME = /^rust-\d{8}T\d{9}Z\.paste\.json$/

/** The routine's answer to an ask, named for the digits of the ask's stamp. */
export const RUST_ANSWER_NAME = /^rust-answer-(\d{8}T\d{9}Z)\.json$/

/** The longest paste, as the phone keeps it (`PASTE_MAX` in `@some-ui/rust-rounds`). */
const PASTE_MAX = 20_000

/** The longest note on an answer, in characters. */
const NOTE_MAX = 200

/** The most paragraphs a reply to a reflection runs to, and the most bytes in all. */
const REPLY_PARAGRAPHS_MAX = 6
const REPLY_BYTES_MAX = 4096

/** What came of an ask: a week revised (focus), commands listed (try), a reflection replied to (reading), or no answer it could give. */
const OUTCOMES: ReadonlySet<unknown> = new Set([
  "folded",
  "listed",
  "replied",
  "refused",
])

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
  "reply",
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

/** A reply's words: a few paragraphs, each one line of text. */
function isReply(reply: unknown): boolean {
  return (
    Array.isArray(reply) &&
    reply.length > 0 &&
    reply.length <= REPLY_PARAGRAPHS_MAX &&
    reply.every(
      (each) =>
        isLine(each, REPLY_BYTES_MAX) &&
        !LINE_BREAK.test(each) &&
        // Half an emoji is no text to the reader at home, which loses it all.
        each.isWellFormed()
    ) &&
    new TextEncoder().encode(reply.join("")).byteLength <= REPLY_BYTES_MAX
  )
}

const NO_AUDIO =
  "an answer carries no audio, and no run of 256 or more letters and digits"
const NO_DRIVE = "an answer carries no Drive link"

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
 * ask's stamp, when it answered, what came of it, the reply when that is
 * what came of it and, if it likes, a short note; nothing else.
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
    NO_AUDIO,
    NO_DRIVE,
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
    return "outcome must be folded, listed, replied or refused"
  }
  if (body.outcome === "replied" && !isReply(body.reply)) {
    return "reply must be 1 to 6 paragraphs, each one line of text, at most 4096 bytes in all"
  }
  if (body.outcome !== "replied" && body.reply !== undefined) {
    return "reply goes only with the outcome replied"
  }
  if (body.note !== undefined && !isLine(body.note, NOTE_MAX)) {
    return "note must be one line of at most 200 characters"
  }
  return null
}
