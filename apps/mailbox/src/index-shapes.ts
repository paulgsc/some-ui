/**
 * Why a body put to `index`, home's bookkeeping for one routine, is refused
 * (README, "What a put must satisfy"): each routine home computes an index for
 * is one entry of `INDEX_ROUTINES`, with its own keys and shape.
 *
 * - MB7 (a promise, held by `__tests__/core.test.ts`' "what home puts"):
 *   every body home's mailbox pass puts, of each shape it files, is taken.
 */

import { SUGGESTED } from "./outcome-shapes"
import { isSetId } from "./quickfire-shapes"
import {
  COMMIT,
  DATA_URI,
  DECISIONS_NAME,
  DRIVE_LINK,
  EVENT_ID,
  isCalendarDay,
  isCount,
  isFingerprint,
  isInstant,
  isPostingPart,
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
  "applications",
  "suggestions",
])
/**
 * What a jobs index may leave out, which a home from before each doesn't send:
 * `applications` (paulgsc/some-ui#4295) and `suggestions` (#4721).
 */
const JOBS_INDEX_OPTIONAL: ReadonlySet<string> = new Set([
  "applications",
  "suggestions",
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
/** The keys of a `some-ui.routine-index/1` body for Quickfire's routine; any other is refused. */
const QUICKFIRE_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "asOf",
  "sets",
])
/** The keys of a `some-ui.routine-index/1` body for the phones' note; any other is refused. */
const PHONES_INDEX_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "routine",
  "home",
  "phones",
  "recordings",
])
/** Most phones one note names; home pairs fewer. */
const PHONES_MAX = 32
/**
 * What a recording is said for, as home names it (paulgsc/server
 * `voice_repo::Of`). A closed set, so a kind can't carry a word of its own: a
 * new one needs a deploy here before home counts it in the note.
 */
const RECORDING_KINDS: ReadonlySet<string> = new Set([
  "reflection",
  "jobs",
  "scene",
  "game",
  "studio",
  "soundbite",
  "lens",
  "leetype",
  "rust-round",
  "interview",
  "hunch",
  "day",
  "quickfire",
  // A reason the owner says when they let an ask pass (C3095): counted here,
  // and never a transcript's (`shapes.ts`), since no routine reads one.
  "jobs-answer",
])
/** Most characters of one pasted error, as home keeps it (paulgsc/server `rust_round_repo::sent::PASTE_MAX_CHARS`). */
const PASTE_MAX_CHARS = 20_000
const NO_AUDIO_INDEX = "an index carries no audio: home keeps the audio"
const NO_DRIVE_INDEX = "an index names no Drive file"

/** One routine's index shape past its keys: why it is refused, or `null`. */
type IndexShape = (
  body: Readonly<Record<string, unknown>>,
  /** The body as sent, which is what the Worker keeps. */
  text: string
) => string | null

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

/** What a value in an application's part of the jobs index is held to. */
type Holds = (value: unknown) => boolean
/** One part's entries: what an entry is called, and each key with what it holds. */
type EntryRules = {
  readonly what: string
  readonly keys: Readonly<Record<string, Holds>>
}

const matches =
  (shape: RegExp): Holds =>
  (value) =>
    typeof value === "string" && shape.test(value)
/** An event's id. */
const isId = matches(EVENT_ID)
/** `IdSchema` in job-desk: a pick's id within its digest. */
const isPickId = matches(/^[a-z0-9][a-z0-9-]{2,40}$/)
const isOneOf = (...words: ReadonlyArray<string | number>): Holds => {
  const known: ReadonlySet<unknown> = new Set(words)
  return (value) => known.has(value)
}
const orNull =
  (holds: Holds): Holds =>
  (value) =>
    value === null || holds(value)

/** Why an entry is not exactly its keys, each holding what it may; or `null`. */
function entryRefusal(entry: unknown, rules: EntryRules): string | null {
  const keys = Object.keys(rules.keys)
  if (!isRecord(entry)) return `each ${rules.what} must be an object`
  // Never the key itself: a refusal carries nothing of the body (home logs it).
  if (Object.keys(entry).some((key) => !Object.hasOwn(rules.keys, key))) {
    return `each ${rules.what} is its ${listed(keys)}, and nothing else`
  }
  const wrong = keys.find((key) => rules.keys[key]?.(entry[key]) !== true)
  return wrong === undefined ? null : `each ${rules.what}'s ${wrong} is wrong`
}

/** What came of an application: `OUTCOMES` in job-desk's `decisions.ts`. */
const EVENTS = [
  "viewed",
  "reply",
  "screen",
  "interview",
  "offer",
  "rejected",
  "no-reply-30d",
] as const

/** A pick's posting; a pick whose digest home can't read has none. */
const POSTING: EntryRules = {
  what: "posting",
  keys: {
    company: isPostingPart,
    title: isPostingPart,
    location: isPostingPart,
  },
}

/** How many applications had each outcome, those none had left out. */
const isHeard: Holds = (value) =>
  isRecord(value) &&
  Object.entries(value).every(
    ([event, count]) => isOneOf(...EVENTS)(event) && isCount(count)
  )

/** The lists of a jobs index's `applications`, each of one kind of entry. */
const APPLICATIONS = {
  picks: {
    what: "pick",
    keys: {
      day: isCalendarDay,
      pickId: isPickId,
      fingerprint: isFingerprint,
      decision: isOneOf("taken", "passed", "archived", "untouched"),
      result: orNull(isOneOf("submitted", "gave-up", "closed")),
      posting: orNull((value) => entryRefusal(value, POSTING) === null),
    },
  },
  outcomes: {
    what: "outcome",
    keys: {
      id: isId,
      fingerprint: isFingerprint,
      event: isOneOf(...EVENTS),
      on: isCalendarDay,
    },
  },
  answers: {
    what: "answer",
    keys: {
      id: isId,
      outcomeId: isId,
      at: isInstant,
      answer: isOneOf("scheduled", "done", "no-go", "go"),
      on: orNull(isCalendarDay),
    },
  },
  calibration: {
    what: "band",
    keys: {
      track: isOneOf("software", "adjacent"),
      score: isOneOf("fit", "odds"),
      tenth: isOneOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
      sent: isCount,
      heard: isHeard,
    },
  },
} as const satisfies Record<string, EntryRules>

/** Those of `applications` that are lists of names: of files, and of outcomes read from mail. */
const APPLICATION_NAMES = {
  unread: matches(DECISIONS_NAME),
  takenBack: isId,
} as const satisfies Record<string, Holds>
const APPLICATION_PARTS = [
  "since",
  ...Object.keys(APPLICATIONS),
  ...Object.keys(APPLICATION_NAMES),
]

/**
 * The jobs index's `applications` (paulgsc/some-ui#4295): what the owner
 * applied to in the last 150 days and how each went, as home works it out
 * from every decisions file it holds. Each entry is exactly its keys: an id,
 * a name or a posting's part held to its shape, a day, a number, or a word of
 * a closed set. The only text it takes is a posting's company, title and
 * place, and no key is for the owner's words (a note, a reason, a debrief's
 * `what`).
 */
function applicationsRefusal(value: unknown): string | null {
  if (!isRecord(value)) return "applications must be an object"
  if (Object.keys(value).some((key) => !APPLICATION_PARTS.includes(key))) {
    return `applications is its ${listed(APPLICATION_PARTS)}, and nothing else`
  }
  if (!isCalendarDay(value.since)) {
    return "applications' since must be the first day it covers"
  }
  for (const [part, holds] of Object.entries<Holds>(APPLICATION_NAMES)) {
    const names = value[part]
    if (!Array.isArray(names) || !names.every(holds)) {
      return `applications' ${part} must be a list of names`
    }
  }
  for (const [part, rules] of Object.entries<EntryRules>(APPLICATIONS)) {
    const entries = value[part]
    if (!Array.isArray(entries)) return `applications' ${part} must be a list`
    for (const entry of entries.values()) {
      const why = entryRefusal(entry, rules)
      if (why !== null) return `applications: ${why}`
    }
  }
  return null
}

/** A job a board suggested that the daily run has yet to settle, by its event. */
const SUGGESTION: EntryRules = {
  what: "suggestion",
  keys: { ...SUGGESTED, on: isCalendarDay },
}

/** The jobs index's `suggestions` (#4721): each exactly its keys, as in its file. */
function suggestionsRefusal(value: unknown): string | null {
  if (!Array.isArray(value)) return "suggestions must be a list"
  for (const entry of value.values()) {
    const why = entryRefusal(entry, SUGGESTION)
    if (why !== null) return `suggestions: ${why}`
  }
  return null
}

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
    shapeOf(["from", "queue", "new"], ["skipped", "notes", "picked"], body) ??
    ("applications" in body ? applicationsRefusal(body.applications) : null) ??
    ("suggestions" in body ? suggestionsRefusal(body.suggestions) : null)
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

/** The keys of each set the Quickfire index lists; any other is refused. */
const RECORDED_SET_KEYS: ReadonlySet<string> = new Set([
  "set",
  "opens",
  "due",
  "closed",
  "cards",
])

/**
 * Quickfire's index (paulgsc/some-ui#4472): sets among the newest home holds,
 * each saying whether its week is over (`closed`), since the routine writes a
 * topic's next round once the last is answered (#4696), each as home's record of it (paulgsc/server
 * `GET /quickfire-sets/:id/record`), named once: each card's picks and the
 * takes said on it, which the routine joins with the set's key. Home's record never holds the key's answers.
 */
const quickfireShape: IndexShape = (body) => {
  const why = asOfRefusal(body) ?? shapeOf([], ["sets"], body)
  if (why !== null) return why
  const sets: unknown = body.sets
  const seen = new Set<string>()
  for (const set of Array.isArray(sets) ? sets.values() : []) {
    if (
      !isRecord(set) ||
      Object.keys(set).some((key) => !RECORDED_SET_KEYS.has(key))
    ) {
      return `each set is its ${listed([...RECORDED_SET_KEYS])}, and nothing else`
    }
    if (!isSetId(set.set)) {
      return "each set's set must be its id, like 2027-w02-rust"
    }
    if (seen.has(set.set)) return "each set is named once"
    seen.add(set.set)
    if (typeof set.closed !== "boolean") {
      return "each set's closed must say whether its week is over"
    }
    if (
      !Array.isArray(set.cards) ||
      !set.cards.every(
        (card) =>
          isRecord(card) &&
          Array.isArray(card.picks) &&
          Array.isArray(card.takes)
      )
    ) {
      return "each set's cards must be a list, each with its picks and takes"
    }
  }
  return null
}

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

const isCommit = matches(COMMIT)
/** How many, none included. */
const isTally: Holds = (value) => value === 0 || isCount(value)

/** One kind's recordings, of every phone together. */
const TALLY: EntryRules = {
  what: "kind of recording",
  keys: { held: isTally, waiting: isTally, refused: isTally },
}

/**
 * The phones' note (paulgsc/some-ui#4345): the version home runs, each paired
 * phone's by its number alone, and how many recordings of each kind home
 * holds, wait on a phone, or were refused. The owner allowed versions and
 * counts and nothing else (2026-12-24), so every key, at any depth, is one of
 * these: no phone's name, no day or moment, no record's title or id. The
 * bytes sent are the bytes kept, so they must be exactly what the body says:
 * a key given twice, of which only the last is read, or a number spelled
 * longer than it is, could carry something else.
 */
const phonesShape: IndexShape = (body, text) => {
  if (text !== JSON.stringify(body)) {
    return "a phones index is written as JSON.stringify writes it"
  }
  if (!isCommit(body.home)) return "home must be the commit home runs"
  const parts = shapeOf(["recordings"], ["phones"], body)
  if (parts !== null) return parts
  const listedPhones: unknown = body.phones
  const phones: ReadonlyArray<unknown> = Array.isArray(listedPhones)
    ? listedPhones
    : []
  if (phones.length > PHONES_MAX) return `phones are at most ${PHONES_MAX}`
  for (const [at, phone] of phones.entries()) {
    const why = entryRefusal(phone, {
      what: "phone",
      // Null for a phone that hasn't said, or a build made with no checkout.
      keys: { phone: (value) => value === at + 1, build: orNull(isCommit) },
    })
    if (why !== null) return why
  }
  const kinds = Object.entries(isRecord(body.recordings) ? body.recordings : {})
  for (const [kind, tally] of kinds) {
    if (!RECORDING_KINDS.has(kind)) {
      return "each kind of recording is one home keeps"
    }
    const why = entryRefusal(tally, TALLY)
    if (why !== null) return why
  }
  return null
}

/** One routine's index: its keys, its shape, and the text the scan reads. */
type IndexRules = {
  readonly keys: ReadonlySet<string>
  /** Those of `keys` a body may leave out; none when absent. */
  readonly optional?: ReadonlySet<string>
  readonly shape: IndexShape
  /** The text the scan for audio and Drive reads; the body as sent when absent. */
  readonly scanned?: (
    body: Readonly<Record<string, unknown>>,
    text: string
  ) => string
}

/** The routines home computes an index for (README, "What a put must satisfy"), each with its keys and shape. */
const INDEX_ROUTINES = {
  jobs: {
    keys: JOBS_INDEX_KEYS,
    optional: JOBS_INDEX_OPTIONAL,
    shape: jobsShape,
  },
  reflections: { keys: REFLECTIONS_INDEX_KEYS, shape: reflectionsShape },
  call: { keys: CALL_INDEX_KEYS, shape: callShape },
  rust: { keys: WEEKLY_INDEX_KEYS, shape: rustShape, scanned: rustScanned },
  interview: { keys: WEEKLY_INDEX_KEYS, shape: interviewShape },
  quickfire: { keys: QUICKFIRE_INDEX_KEYS, shape: quickfireShape },
  phones: { keys: PHONES_INDEX_KEYS, shape: phonesShape },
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
  const missing = [...routine.keys].find(
    (key) => !(key in body) && routine.optional?.has(key) !== true
  )
  if (missing !== undefined) return `the ${what} carries ${missing}`
  return routine.shape(body, text)
}
