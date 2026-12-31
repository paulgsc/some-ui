/**
 * The checks every kind's shape is built from (README, "What a put must
 * satisfy"): the words a body's values are held to, and the scan that finds
 * audio or a Drive link in a body's text as sent. Each kind's own refusal is
 * `shapes.ts`'s, and home's index's `index-shapes.ts`'s.
 */

export const SHA256_HEX = /^[0-9a-f]{64}$/
/** A git commit: its 40 lower-case hex digits. */
export const COMMIT = /^[0-9a-f]{40}$/
// oxlint-disable-next-line no-control-regex -- the point is to find control characters
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
/** A line or paragraph separator: text with one runs over more than one line. */
export const LINE_BREAK = /[\u2028\u2029]/
/**
 * Space at either end, as Rust's `str::trim` takes it (Unicode White_Space,
 * which leaves out U+FEFF, unlike JavaScript's `trim`): home trims text so.
 */
const EDGE_SPACE = /^\p{White_Space}|\p{White_Space}$/u

/** A count on home: a whole number from 1. */
/** Text home keeps: 1 to `max` characters, printable, with no space at either end. */
export function isLine(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value !== "" &&
    !EDGE_SPACE.test(value) &&
    [...value].length <= max &&
    !CONTROL.test(value)
  )
}

/** Most characters of a posting's company, title or place; home sends no posting with a longer one. */
const POSTING_PART_MAX = 300

/** A posting's company, title or place: one line. */
export const isPostingPart = (value: unknown): value is string =>
  isLine(value, POSTING_PART_MAX) && !LINE_BREAK.test(value)

/** `fingerprint()` in job-desk: a posting's three parts, each held as they are. */
export function isFingerprint(value: unknown): value is string {
  const parts = typeof value === "string" ? value.split("|") : []
  return parts.length === 3 && parts.every(isPostingPart)
}

export function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1
}

/** `EventIdSchema` in job-desk: the phone's and home's id for an event. */
export const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/
/** A Jobs decisions file's name, as the `decisions` folder takes it. */
export const DECISIONS_NAME = /^decisions-\d{4}-\d{2}-\d{2}(-\d+)?\.json$/

export const AUDIO_KEY =
  /audio|sound|wav|webm|ogg|opus|m4a|mp3|base64|bytes|blob/i
export const DRIVE_KEY = /drive|file_?id/i
export const DATA_URI = /\bdata:[\w.+-]+\/[\w.+-]+[;,]/i
export const DRIVE_LINK =
  /drive\.google\.com|docs\.google\.com\/(uc|open|file)/i
/**
 * Encoded bytes, not speech: a run in base64's alphabet longer than any id
 * a transcript holds (a `ref` is at most 200), once line breaks are gone.
 */
const ENCODED_RUN = /[A-Za-z0-9+/=_-]{256,}/
/** home's note ids and refs (`voice_repo::is_name` in paulgsc/server). */
export const NOTE_ID = /^[A-Za-z0-9_.:-]{1,64}$/
export const NOTE_REF = /^[A-Za-z0-9_.:-]{1,200}$/
/** Whisper's language code, as `en` or `ko`. */
export const LANGUAGE = /^[a-z]{2,3}$/

const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/

export function isInstant(value: unknown): boolean {
  return (
    typeof value === "string" &&
    INSTANT.test(value) &&
    !Number.isNaN(Date.parse(value))
  )
}

/**
 * Whether `text` is `body` as `JSON.stringify` writes it, with no indent or
 * with two spaces and a last newline, as `put` sends one. A key given twice,
 * whose first value `JSON.parse` drops, never is.
 */
export const isPlainlyWritten = (
  text: string,
  body: Readonly<Record<string, unknown>>
): boolean =>
  text === JSON.stringify(body) || text === `${JSON.stringify(body, null, 2)}\n`

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * A `YYYY-MM-DD` that names a day on the calendar: `Date.parse` takes
 * `2026-02-30` as 2 March, so the parts are checked to come back unchanged.
 */
export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== "string") return false
  const [, y, m, d] = (DAY.exec(value) ?? []).map(Number)
  if (y === undefined || m === undefined || d === undefined) return false
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  )
}

/**
 * Audio or a Drive link in a body's text as sent, so a key given twice,
 * whose first value `JSON.parse` drops, is read too: `noAudio` or `noDrive`,
 * or `null` for neither.
 */
function carriesRefusal(
  text: string,
  noAudio: string,
  noDrive: string
): string | null {
  const flat = text.replace(/\\[nr]|[\r\n]/g, "").replaceAll("\\/", "/")
  if (DATA_URI.test(text) || ENCODED_RUN.test(flat)) return noAudio
  if (DRIVE_LINK.test(text)) return noDrive
  return null
}

/**
 * The start every lane's shape check shares: audio or a Drive link anywhere
 * in the text as sent, then a key outside `keys`, refused as audio, as Drive
 * or as `not part of a <what>`. `null` when neither.
 */
export function shapeRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  keys: ReadonlySet<string>,
  noAudio: string,
  noDrive: string,
  what: string
): string | null {
  const carried = carriesRefusal(text, noAudio, noDrive)
  if (carried !== null) return carried
  const extra = Object.keys(body).find((key) => !keys.has(key))
  if (extra === undefined) return null
  if (AUDIO_KEY.test(extra)) return noAudio
  if (DRIVE_KEY.test(extra)) return noDrive
  return `${extra} is not part of ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}`
}

/** `WEEK_ID` in `packages/ui/rust-rounds/src/lib/formats/week.ts`, which this Worker cannot import. */
export const WEEK_ID = /^\d{4}-w(?:0[1-9]|[1-4]\d|5[0-3])$/

// oxlint-disable-next-line one-owner/no-local-primitive -- the deployed Worker has no core-utils dependency (#2112)
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
