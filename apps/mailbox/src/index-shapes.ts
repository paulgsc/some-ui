/**
 * Why a body put to `index`, home's bookkeeping for one routine, is refused
 * (README, "What a put must satisfy"): each routine home computes an index for
 * is one entry of `INDEX_ROUTINES`, with its own keys and shape.
 *
 * - MB7 (a promise, held by `__tests__/core.test.ts`' "what home puts"):
 *   every body home's mailbox pass puts, of each shape it files, is taken.
 */

import {
  DATA_URI,
  DRIVE_LINK,
  isCalendarDay,
  isInstant,
  isRecord,
  SHA256_HEX,
  shapeRefusal,
  WEEK_ID,
} from "./shape-checks"

/** The keys of a `some-ui.routine-index/1` body for the jobs routine; any other is refused. */
const JOBS_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "day",
  "validThrough",
  "asOf",
  "from",
  "skipped",
  "queue",
  "new",
  "notes",
  "picked",
])
/** The keys of a `some-ui.routine-index/1` body for the reflections routine; any other is refused. */
const REFLECTIONS_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "asOf",
  "validUntil",
  "skipped",
  "answered",
  "words",
  "recent",
  "unopened",
  "reflections",
  "prompts",
])
/** The keys of a `some-ui.routine-index/1` body for the weekly call's routine; any other is refused. */
const CALL_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "asOf",
  "held",
])
/** The keys of each week the call index lists; any other is refused. */
const HELD_WEEK_KEYS: ReadonlySet<string> = new Set(["from", "to", "sha256"])
/** The keys of a `some-ui.routine-index/1` body for a weekly routine (Rust Rounds, the interview week); any other is refused. */
const WEEKLY_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "asOf",
  "weeks",
])
/** Most characters of one pasted error, as home keeps it (paulgsc/server `rust_round_repo::sent::PASTE_MAX_CHARS`). */
const PASTE_MAX_CHARS = 20_000
const NO_AUDIO_INDEX = "an index carries no audio: home keeps the audio"
const NO_DRIVE_INDEX = "an index names no Drive file"

/** One routine's index shape past its keys: why it is refused, or `null`. */
type IndexShape = (body: Readonly<Record<string, unknown>>) => string | null

function shapeOf(
  objects: ReadonlyArray<string>,
  lists: ReadonlyArray<string>,
  body: Readonly<Record<string, unknown>>
): string | null {
  for (const key of objects) {
    if (!isRecord(body[key])) return `${key} must be an object`
  }
  for (const key of lists) {
    if (!Array.isArray(body[key])) return `${key} must be a list`
  }
  return null
}

const asOfRefusal = (body: Readonly<Record<string, unknown>>): string | null =>
  body.asOf !== null && !isInstant(body.asOf)
    ? "asOf must be when home last took in what the index counts"
    : null

/** The jobs index: a day, the last day its queue holds, and its parts. */
const jobsShape: IndexShape = (body) => {
  if (!isCalendarDay(body.day)) return "day must be the day the index is for"
  if (
    body.validThrough !== null &&
    (!isCalendarDay(body.validThrough) || body.validThrough < body.day)
  ) {
    return "validThrough must be a day from day on, or null"
  }
  return (
    asOfRefusal(body) ??
    shapeOf(["from", "queue", "new"], ["skipped", "notes", "picked"], body)
  )
}

/**
 * The reflections index: the moment it next changes, after `asOf`, and its
 * parts.
 */
const reflectionsShape: IndexShape = (body) => {
  const asOf = asOfRefusal(body)
  if (asOf !== null) return asOf
  if (
    body.validUntil !== null &&
    (!isInstant(body.validUntil) ||
      body.asOf === null ||
      Date.parse(String(body.validUntil)) <= Date.parse(String(body.asOf)))
  ) {
    return "validUntil must be a moment after asOf, or null"
  }
  return shapeOf(
    ["answered", "unopened"],
    ["skipped", "words", "recent", "reflections", "prompts"],
    body
  )
}

/**
 * The weekly call's index (paulgsc/some-ui#2635, ST36): when home last took a
 * week, and every week it holds, each named once by its days and the SHA-256
 * of the bytes home keeps. The routine lets a week leave `paulgsc/testing`
 * only once this lists it, so the Worker holds each week to its shape.
 */
const callShape: IndexShape = (body) => {
  if (!isInstant(body.asOf)) return "asOf must be when home last took a week"
  const list = shapeOf([], ["held"], body)
  if (list !== null) return list
  const held: unknown = body.held
  const seen = new Set<string>()
  for (const week of Array.isArray(held) ? held.values() : []) {
    if (
      !isRecord(week) ||
      Object.keys(week).some((key) => !HELD_WEEK_KEYS.has(key)) ||
      [...HELD_WEEK_KEYS].some((key) => !(key in week))
    ) {
      return "each held week is its from, to and sha256"
    }
    if (
      !isCalendarDay(week.from) ||
      !isCalendarDay(week.to) ||
      week.to < week.from
    ) {
      return "each held week runs from a day to a day no earlier"
    }
    if (typeof week.sha256 !== "string" || !SHA256_HEX.test(week.sha256)) {
      return "each held week's sha256 is 64 lower-case hex characters"
    }
    if (seen.has(week.from)) return "each held week is named once"
    seen.add(week.from)
  }
  return null
}

/** The pasted errors' texts in a Rust Rounds index, each as `JSON.parse` kept it. */
function pastedTexts(body: Readonly<Record<string, unknown>>): Array<string> {
  const weeks: unknown = body.weeks
  return (Array.isArray(weeks) ? weeks : []).flatMap((week: unknown) => {
    const pastes: unknown = isRecord(week) ? week.pastes : undefined
    return (Array.isArray(pastes) ? pastes : []).flatMap((paste: unknown) =>
      isRecord(paste) && typeof paste.text === "string" ? [paste.text] : []
    )
  })
}

/** `lists` said as a sentence names them: "a and b", "a, b and c". */
const listed = (lists: ReadonlyArray<string>): string =>
  lists.length < 2
    ? lists.join("")
    : `${lists.slice(0, -1).join(", ")} and ${lists.at(-1) ?? ""}`

/**
 * What a weekly routine's index (Rust Rounds', the interview week's) holds
 * of each week, as home's record of it: a final week, named once by its id,
 * whose `lists` are lists. Why not, or `null`.
 */
function finalWeeksRefusal(
  body: Readonly<Record<string, unknown>>,
  lists: ReadonlyArray<string>
): string | null {
  const asOf = asOfRefusal(body)
  if (asOf !== null) return asOf
  const list = shapeOf([], ["weeks"], body)
  if (list !== null) return list
  const weeks: unknown = body.weeks
  const seen = new Set<string>()
  for (const week of Array.isArray(weeks) ? weeks.values() : []) {
    if (!isRecord(week)) return "each week must be an object"
    if (typeof week.week !== "string" || !WEEK_ID.test(week.week)) {
      return "each week's week must be its id, like 2026-w46"
    }
    if (seen.has(week.week)) return "each week is named once"
    seen.add(week.week)
    if (week.closed !== true) return "each week must be past its deadline"
    if (
      week.sent !== null &&
      !(isRecord(week.sent) && week.sent.draft === false)
    ) {
      return "each week's send must be its final, or null"
    }
    if (!lists.every((key) => Array.isArray(week[key]))) {
      return `each week's ${listed(lists)} must be lists`
    }
  }
  return null
}

/**
 * The interview week's index (IW4, paulgsc/some-ui#2935): every final week
 * among the newest home holds, each as home's record of it (paulgsc/server
 * `GET /interview-weeks/:id/record`), so the essay routine (IW6) writes from
 * the final record, never a draft. It holds no text the owner typed, so the
 * whole body is scanned for audio and Drive links.
 */
const interviewShape: IndexShape = (body) =>
  finalWeeksRefusal(body, ["questions", "cards", "unanswered", "unread"])

/**
 * The Rust Rounds index (RR18, paulgsc/some-ui#2693): every final week among
 * the newest home holds, each as home's record of it
 * (paulgsc/server `GET /rust-weeks/:id/record`), so the Monday routine writes
 * each essay from the final record, never a draft. A pasted error is the
 * owner's own text, and a linker's symbol can run past 256 base64-like
 * characters, so the scan for encoded bytes leaves each paste's text out
 * (`rustScanned`); a paste is still held to no `data:` URI, no Drive link and
 * home's own length.
 */
const rustShape: IndexShape = (body) => {
  const weeks = finalWeeksRefusal(body, ["tickets", "pastes"])
  if (weeks !== null) return weeks
  for (const text of pastedTexts(body)) {
    // Home counts characters, not UTF-16 units (`chars().count()`).
    if ([...text].length > PASTE_MAX_CHARS) {
      return `a pasted error is at most ${PASTE_MAX_CHARS} characters`
    }
    if (DATA_URI.test(text)) return NO_AUDIO_INDEX
    if (DRIVE_LINK.test(text)) return NO_DRIVE_INDEX
  }
  return null
}

/**
 * The text the scan for audio reads in a Rust Rounds index: the body as sent,
 * less each pasted error's text where it stands as a `"text"` value, written
 * as `JSON.stringify` writes it with no space after the key, as home writes it.
 * The same string under any other key stays in and is scanned, and so does a
 * text written any other way.
 */
const rustScanned = (
  body: Readonly<Record<string, unknown>>,
  text: string
): string =>
  pastedTexts(body).reduce(
    (rest, paste) =>
      rest.replaceAll(`"text":${JSON.stringify(paste)}`, '"text":""'),
    text
  )

/** One routine's index: its keys, its shape, and the text the scan reads. */
type IndexRules = {
  readonly keys: ReadonlySet<string>
  readonly shape: IndexShape
  /** The text the scan for audio and Drive reads; the body as sent when absent. */
  readonly scanned?: (
    body: Readonly<Record<string, unknown>>,
    text: string
  ) => string
}

/** The routines home computes an index for (README, "What a put must satisfy"), each with its keys and shape. */
const INDEX_ROUTINES = {
  jobs: { keys: JOBS_INDEX_KEYS, shape: jobsShape },
  reflections: { keys: REFLECTIONS_INDEX_KEYS, shape: reflectionsShape },
  call: { keys: CALL_INDEX_KEYS, shape: callShape },
  rust: { keys: WEEKLY_INDEX_KEYS, shape: rustShape, scanned: rustScanned },
  interview: { keys: WEEKLY_INDEX_KEYS, shape: interviewShape },
} as const satisfies Record<string, IndexRules>

type IndexRoutine = keyof typeof INDEX_ROUTINES

function isIndexRoutine(value: unknown): value is IndexRoutine {
  return typeof value === "string" && Object.hasOwn(INDEX_ROUTINES, value)
}

/**
 * README, "What a put must satisfy": an index is home's bookkeeping for one
 * routine, that routine's own keys only, and text.
 */
export function indexRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  if (!isIndexRoutine(body.routine)) {
    return `routine must be ${Object.keys(INDEX_ROUTINES).join(" or ")}`
  }
  const routine: IndexRules = INDEX_ROUTINES[body.routine]
  const what = `${String(body.routine)} index`
  const shape = shapeRefusal(
    body,
    routine.scanned?.(body, text) ?? text,
    routine.keys,
    NO_AUDIO_INDEX,
    NO_DRIVE_INDEX,
    what
  )
  if (shape !== null) return shape
  if (!name.startsWith(`index-${String(body.routine)}-`)) {
    return "the name must carry the body's routine"
  }
  const missing = [...routine.keys].find((key) => !(key in body))
  if (missing !== undefined) return `the ${what} carries ${missing}`
  return routine.shape(body)
}
