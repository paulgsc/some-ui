/**
 * Why a put's body of each kind the mailbox itself holds to a shape is
 * refused (README, "What a put must satisfy"), past its schema: a transcript,
 * a note on an episode, a take ready for pickup and its answer, a snip list,
 * a written reflection, a prompt, Drive's list of takes, a week and an
 * essay's script. Each is a member of a folder's rules in `folders.ts`; home's
 * index is `index-shapes.ts`'s.
 *
 * - MB2: which of these refusals take the owner's decision to loosen is the
 *   list in its "Falsified by" (README.md, "Gray-area invariants").
 * - MB7 (a promise, held by `__tests__/core.test.ts`' "what home puts"):
 *   every body home's mailbox pass puts, of each shape it files, is taken.
 */

import {
  AUDIO_KEY,
  COMMIT,
  DRIVE_KEY,
  isCalendarDay,
  isCount,
  isInstant,
  isLine,
  isRecord,
  LANGUAGE,
  NOTE_ID,
  NOTE_REF,
  SHA256_HEX,
  shapeRefusal,
  WEEK_ID,
} from "./shape-checks"

/** The keys of a `some-ui.voice-transcript/1` body; any other is refused. */
const TRANSCRIPT_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "note",
  "of",
  "ref",
  "at",
  "text",
  "language",
  "model",
  "heardAt",
  "words",
  "verdict",
  "about",
])
/** The keys of one heard word in a transcript's `words`; any other is refused. */
const WORD_KEYS: ReadonlySet<string> = new Set([
  "text",
  "startMs",
  "endMs",
  "p",
  "language",
])
/**
 * What home made of a transcript (HEARD1, paulgsc/server#908), as
 * `voice_repo::verdict::Verdict` serialises it; any other key is refused.
 */
const VERDICT_KEYS: ReadonlySet<string> = new Set([
  "kind",
  "reasons",
  "rule",
  "signals",
])
const VERDICT_KINDS: ReadonlySet<unknown> = new Set([
  "heard",
  "garbled",
  "nothing_said",
  "failed",
])
/** The kinds a transcript filed with no text may carry: home heard nothing said, or never heard it. */
const SILENT_KINDS: ReadonlySet<unknown> = new Set(["nothing_said", "failed"])
/** `voice_repo::verdict::Signals`' numbers, each `null` where home stored none (serde writes a non-finite `f64` so). */
const SIGNAL_NUMBERS: ReadonlyArray<string> = [
  "avgLogprob",
  "compressionRatio",
  "noSpeechProb",
  "unsureShare",
  "languageP",
  "wordsPerSecond",
  "peakDbfs",
  "rmsDbfs",
]
const SIGNAL_KEYS: ReadonlySet<string> = new Set([
  ...SIGNAL_NUMBERS,
  "language",
  "expectedLanguage",
  "speechMs",
])
/** A verdict's reason (`low_confidence`, `too_long`) or rule (`heard-1`). */
const VERDICT_WORD = /^[a-z0-9_-]{1,40}$/
const REASONS_MAX = 16
const VERDICT_SHAPE =
  "verdict must be what home made of it: kind, reasons, rule and signals, or null"

/**
 * README, "What a put must satisfy": a transcript's or a pickup's `verdict`,
 * `null` for one kept before verdicts were.
 */
function verdictRefusal(verdict: unknown): string | null {
  if (verdict === null) return null
  if (!isRecord(verdict)) return VERDICT_SHAPE
  const keys = Object.keys(verdict)
  if (
    keys.length !== VERDICT_KEYS.size ||
    keys.some((key) => !VERDICT_KEYS.has(key))
  )
    return VERDICT_SHAPE
  const { kind, reasons, rule, signals } = verdict
  if (!VERDICT_KINDS.has(kind)) return VERDICT_SHAPE
  if (
    !Array.isArray(reasons) ||
    reasons.length > REASONS_MAX ||
    !reasons.every((r) => typeof r === "string" && VERDICT_WORD.test(r))
  )
    return VERDICT_SHAPE
  if (typeof rule !== "string" || !VERDICT_WORD.test(rule)) return VERDICT_SHAPE
  if (signals === null) return null
  if (!isRecord(signals)) return VERDICT_SHAPE
  const named = Object.keys(signals)
  if (
    named.length !== SIGNAL_KEYS.size ||
    named.some((key) => !SIGNAL_KEYS.has(key))
  )
    return VERDICT_SHAPE
  if (
    !SIGNAL_NUMBERS.every(
      (key) =>
        signals[key] === null ||
        (typeof signals[key] === "number" && Number.isFinite(signals[key]))
    )
  )
    return VERDICT_SHAPE
  const { language, expectedLanguage, speechMs } = signals
  // Home stores no detected language as "" (`unwrap_or_default`).
  if (
    typeof language !== "string" ||
    (language !== "" && !LANGUAGE.test(language))
  )
    return VERDICT_SHAPE
  if (
    expectedLanguage !== null &&
    (typeof expectedLanguage !== "string" || !LANGUAGE.test(expectedLanguage))
  )
    return VERDICT_SHAPE
  if (
    typeof speechMs !== "number" ||
    !Number.isSafeInteger(speechMs) ||
    speechMs < 0
  )
    return VERDICT_SHAPE
  return null
}

/** More words than a note can hold: ten minutes at twenty a second. */
const WORDS_MAX = 12_000
const NO_AUDIO = "a transcript carries no audio: home keeps the audio"
const NO_DRIVE = "a transcript names no Drive file: home keeps the audio"

const NOTE_OF: ReadonlySet<unknown> = new Set([
  "reflection",
  "jobs",
  "scene",
  "studio",
  "rust-round",
  "interview",
  "quickfire",
  "soundbite",
])

/**
 * The wings a note said with Speak may name first in its `ref`
 * (paulgsc/some-ui#4724), and whether one begun there is for a routine as it
 * is. Begun in Self, in Clock, on the start page or in Settings, it is for one
 * only once the owner said it is about the app (C3205). A soundbite from
 * before Speak names none of them (`direct`), so it is for none.
 */
const SPOKEN_WINGS: ReadonlyMap<string, "routine" | "app-only"> = new Map([
  ["practice", "routine"],
  ["studio", "routine"],
  ["jobs", "routine"],
  ["cast", "routine"],
  ["self", "app-only"],
  ["clock", "app-only"],
  ["start", "app-only"],
  ["settings", "app-only"],
])

/** README, "What a put must satisfy": a note said with Speak, past its kind. */
function spokenRefusal(
  of: unknown,
  ref: string,
  about: unknown
): string | null {
  if (of !== "soundbite")
    return about === undefined ? null : "about is a soundbite's alone"
  if (about !== undefined && about !== "this" && about !== "app")
    return "about must be this or app, or left out while nobody said"
  const goes = SPOKEN_WINGS.get(ref.split(":")[0] ?? "")
  if (goes === undefined) return "a soundbite's ref must start with its wing"
  return goes === "app-only" && about !== "app"
    ? "a note said there stays home, unless it is about the app"
    : null
}

/**
 * Whether a note is one taken back: begun where its words stay home, filed
 * once as about the app, and said since not to be. It says only that, with no
 * words and no verdict, so the routine drops what it was told.
 */
const isTakenBack = (body: Readonly<Record<string, unknown>>): boolean =>
  body.of === "soundbite" &&
  typeof body.ref === "string" &&
  SPOKEN_WINGS.get(body.ref.split(":")[0] ?? "") === "app-only" &&
  body.about === "this" &&
  body.text === "" &&
  body.verdict === null

/**
 * README, "What a put must satisfy": a transcript is text, and only its own
 * keys.
 */
export function transcriptRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    TRANSCRIPT_KEYS,
    NO_AUDIO,
    NO_DRIVE,
    "transcript"
  )
  if (shape !== null) return shape
  if (typeof body.note !== "string" || !NOTE_ID.test(body.note)) {
    return "note must be the note's id"
  }
  const prefix = `transcript-${body.note}-`
  if (
    !name.startsWith(prefix) ||
    !/^[1-9]\d{0,18}\.json$/.test(name.slice(prefix.length))
  ) {
    return "the name must carry the note's id"
  }
  if (!NOTE_OF.has(body.of))
    return "of must be reflection, jobs, scene, studio, rust-round, interview, quickfire or soundbite"
  if (typeof body.ref !== "string" || !NOTE_REF.test(body.ref)) {
    return "ref must name what the note belongs to"
  }
  const takenBack = isTakenBack(body)
  const spoken = takenBack ? null : spokenRefusal(body.of, body.ref, body.about)
  if (spoken !== null) return spoken
  if (!isInstant(body.at)) return "at must be when the note was recorded"
  if (body.verdict !== undefined) {
    const verdict = verdictRefusal(body.verdict)
    if (verdict !== null) return verdict
  }
  // A note of any kind home found silent, or never heard, is filed with no
  // text, no language and no words beside the verdict that says which, so no
  // routine waits on it (HEARD1, C2956).
  const silent =
    takenBack ||
    (body.text === "" &&
      isRecord(body.verdict) &&
      SILENT_KINDS.has(body.verdict.kind))
  if (silent) {
    if (body.language !== null) {
      return "language must be null for a take home heard nothing in"
    }
    if (Array.isArray(body.words) && body.words.length > 0) {
      return "words must be empty for a take home heard nothing in"
    }
  } else {
    if (typeof body.text !== "string" || body.text.trim() === "") {
      return "text must be what home heard"
    }
    if (typeof body.language !== "string" || !LANGUAGE.test(body.language)) {
      return "language must be the language heard, as en or ko"
    }
  }
  if (
    typeof body.model !== "string" ||
    body.model.trim() === "" ||
    body.model.length > 100
  ) {
    return "model must name the model that heard it"
  }
  if (!isInstant(body.heardAt)) return "heardAt must be when home heard it"
  if (body.words !== undefined) return wordsRefusal(body.words)
  return null
}

/** README, "What a put must satisfy": a transcript's `words`. */
function wordsRefusal(words: unknown): string | null {
  const why = "words must be each word heard, with its time and how sure"
  if (!Array.isArray(words) || words.length > WORDS_MAX) return why
  for (const word of words) {
    if (!isRecord(word)) return why
    if (Object.keys(word).some((key) => !WORD_KEYS.has(key))) return why
    const { text, startMs, endMs, p } = word
    if (typeof text !== "string" || text.trim() === "") return why
    if (
      typeof startMs !== "number" ||
      typeof endMs !== "number" ||
      !Number.isInteger(startMs) ||
      !Number.isInteger(endMs) ||
      startMs < 0 ||
      endMs < startMs
    )
      return why
    if (p !== undefined && (typeof p !== "number" || !(p >= 0 && p <= 1)))
      return why
    const { language } = word
    if (
      language !== undefined &&
      (typeof language !== "string" || !LANGUAGE.test(language))
    )
      return why
  }
  return null
}

/**
 * The keys of a `some-ui.episode-note/1` body: a note the owner left at a
 * moment of one of a feed's episodes (paulgsc/some-ui#2745, SFEED6), as home
 * keeps it. Any other is refused.
 */
const FEEDBACK_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "note",
  "feed",
  "episode",
  "atMs",
  "categories",
  "take",
  "writtenAt",
])
const FEEDS: ReadonlySet<unknown> = new Set(["call", "playoff-delta"])
/**
 * SFEED decision 7's set, in its order, final by decision 10 (#2670), as the
 * phone's `NoteSchema` holds it (some-ui#2747).
 */
const CATEGORIES: ReadonlyArray<string> = [
  "shallow",
  "technical",
  "missedIntuition",
  "unsupported",
  "tooLong",
  "tooShort",
  "textClipped",
  "slideShakes",
  "overlap",
  "hardToRead",
  "pacing",
  "voice",
  "musicLoud",
  "subtitlesOff",
]
const NO_AUDIO_FEEDBACK =
  "a note carries no audio: a spoken one goes as its take's transcript"
const NO_DRIVE_FEEDBACK = "a note names no Drive file"

/** Picked from the fixed set, at least one, each once, in its order. */
function isPicked(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false
  let before = -1
  return value.every((category) => {
    const place =
      typeof category === "string" ? CATEGORIES.indexOf(category) : -1
    const next = place > before
    before = place
    return next
  })
}

/**
 * README, "What a put must satisfy": a note on an episode is which episode,
 * the moment, what it is about, the take that says it if one does, and when
 * it was written, and nothing else.
 */
export function feedbackRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    FEEDBACK_KEYS,
    NO_AUDIO_FEEDBACK,
    NO_DRIVE_FEEDBACK,
    "note"
  )
  if (shape !== null) return shape
  if (typeof body.note !== "string") return "note must be the note's id"
  if (name !== `feedback-${body.note}.json`) {
    return "the name must carry the note's id"
  }
  if (!FEEDS.has(body.feed)) return "feed must be call or playoff-delta"
  if (typeof body.episode !== "string" || !NOTE_REF.test(body.episode)) {
    return "episode must name the episode"
  }
  const { atMs } = body
  if (typeof atMs !== "number" || !Number.isSafeInteger(atMs) || atMs < 0) {
    return "atMs must be the moment, in whole milliseconds from the start"
  }
  if (!isPicked(body.categories)) {
    return "categories must be the fixed set's, each once, in its order"
  }
  if (
    body.take !== null &&
    (typeof body.take !== "string" || !NOTE_ID.test(body.take))
  ) {
    return "take must be the spoken note's take id, or null"
  }
  if (!isInstant(body.writtenAt)) return "writtenAt must be when it was written"
  return null
}

/**
 * The keys of a `some-ui.take-pickup/1` body: a Studio take the owner moved
 * to ready for pickup, as home files it for the routine (CONVEYOR3,
 * paulgsc/some-ui#2875). Its labels go; the move's comment stays home
 * (owner, 2026-11-13). Any other key is refused.
 */
const PICKUP_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "note",
  "ref",
  "heard",
  "verdict",
  "labels",
  "readyAt",
  "seq",
])
/** The keys of a `some-ui.take-picked/1` body: the routine's answer to one pickup. */
const PICKED_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "note",
  "seq",
  "issue",
])
/** Home's bounds on a take's labels (`conveyor::MAX_LABELS`, `MAX_LABEL_CHARS` in paulgsc/server). */
const LABELS_MAX = 8
const LABEL_CHARS_MAX = 32
/** `<owner>/<repo>#<n>`, as home's `conveyor::is_issue` reads it. */
const ISSUE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}#[1-9]\d{0,8}$/
const NO_AUDIO_TAKE = "a take carries no audio: home keeps the audio"
const NO_DRIVE_TAKE = "a take names no Drive file: home keeps the audio"

/** Labels as home keeps them: at most 8, each 1 to 32 printable characters with no space at either end. */
function isLabels(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > LABELS_MAX) return false
  return value.every((label) => isLine(label, LABEL_CHARS_MAX))
}

/** The note and move a pickup or its answer is named for: `<folder>-<note>-<seq>.json`. */
function moveNameRefusal(
  body: Readonly<Record<string, unknown>>,
  name: string,
  folder: string
): string | null {
  if (typeof body.note !== "string" || !NOTE_ID.test(body.note)) {
    return "note must be the take's id"
  }
  if (!isCount(body.seq)) {
    return "seq must be the ready-for-pickup move's number"
  }
  if (name !== `${folder}-${body.note}-${String(body.seq)}.json`) {
    return "the name must carry the take's id and the move's number"
  }
  return null
}

/**
 * README, "What a put must satisfy": a take ready for pickup is its id, what
 * it belongs to, what home heard, its labels, when it was moved and that
 * move's number, and nothing else: no audio, and no comment.
 */
export function pickupRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    PICKUP_KEYS,
    NO_AUDIO_TAKE,
    NO_DRIVE_TAKE,
    "take ready for pickup"
  )
  if (shape !== null) return shape
  const named = moveNameRefusal(body, name, "pickup")
  if (named !== null) return named
  if (typeof body.ref !== "string" || !NOTE_REF.test(body.ref)) {
    return "ref must name the shot the take belongs to"
  }
  if (typeof body.heard !== "string" || body.heard.trim() === "") {
    return "heard must be what home heard in the take"
  }
  if (body.verdict !== undefined) {
    const verdict = verdictRefusal(body.verdict)
    if (verdict !== null) return verdict
  }
  if (!isLabels(body.labels)) {
    return "labels must be the take's, at most 8, each 1 to 32 printable characters with no space at either end"
  }
  if (!isInstant(body.readyAt)) {
    return "readyAt must be when the take was moved to ready for pickup"
  }
  return null
}

/**
 * The keys of a `some-ui.snips/1` body: a capture's own `manifest.json`, as
 * home fetched it with its bundle (SNIPS2's fourth step, paulgsc/some-ui#3116;
 * the bundle's contract is `docs/snips.md` at the repo's root). Any other is
 * refused.
 */
const SNIPS_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "appVersion",
  "commit",
  "run",
  "frozenAt",
  "data",
  "snips",
  "unreached",
])
/** The keys of one snip's record (`SnipRecordSchema` in `@some-ui/video-render`). */
const SNIP_KEYS: ReadonlySet<string> = new Set([
  "id",
  "surface",
  "build",
  "route",
  "path",
  "viewport",
  "width",
  "height",
  "scale",
  "regions",
  "appVersion",
  "module",
  "shows",
  "description",
  "image",
  "recording",
])
/** The keys of a snip's file: its name in the bundle, kind, size and SHA-256, never its bytes. */
const SNIP_FILE_KEYS: ReadonlySet<string> = new Set([
  "name",
  "kind",
  "bytes",
  "sha256",
])
/** A snip's picture is a PNG; its recording, where the screen moved, an `mp4` or `webm`. */
const SNIP_FILE_KINDS = {
  image: new Set<unknown>(["png"]),
  recording: new Set<unknown>(["mp4", "webm"]),
} as const
/** A key that names a picture's bytes, where any level of a snip list has one too many. */
const PICTURE_KEY = /image|picture|png|pixel|frame|audio|bytes|base64|blob/i
/** The capture's run, as its manifest names it: its id ends the address. */
const RUN =
  /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/([1-9]\d{0,19})$/
const NO_PICTURE = "a snip list carries no picture: a capture makes it again"
const NO_DRIVE_SNIP = "a snip list names no Drive file"

/** Why one snip's file (`image` or `recording`) is refused, or `null`. */
function snipFileRefusal(
  file: unknown,
  what: "image" | "recording"
): string | null {
  if (!isRecord(file))
    return `${what} must be the file's name, kind, size and SHA-256`
  const extra = Object.keys(file).find((key) => !SNIP_FILE_KEYS.has(key))
  if (extra !== undefined) {
    if (PICTURE_KEY.test(extra) || AUDIO_KEY.test(extra)) return NO_PICTURE
    return `${extra} is not part of a snip's file: only its name, kind, size and SHA-256`
  }
  if (typeof file.name !== "string" || file.name === "")
    return `${what} must name its file`
  if (!SNIP_FILE_KINDS[what].has(file.kind))
    return what === "image"
      ? "image must be a png"
      : "recording must be an mp4 or webm"
  if (
    typeof file.bytes !== "number" ||
    !Number.isSafeInteger(file.bytes) ||
    file.bytes < 1
  ) {
    return `${what} must say its size in bytes`
  }
  if (typeof file.sha256 !== "string" || !SHA256_HEX.test(file.sha256)) {
    return `${what} must carry its SHA-256, in lower-case hex`
  }
  return null
}

/**
 * README, "What a put must satisfy": a snip list is the capture's manifest,
 * named for its commit and run, every record its own keys and each file
 * by its name, size and hash, never its picture (owner, 2026-11-17, #3114: "the routine never
 * sees images, only metadata").
 */
export function snipsRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  if (
    Object.keys(body).some(
      (key) => !SNIPS_KEYS.has(key) && PICTURE_KEY.test(key)
    )
  )
    return NO_PICTURE
  const shape = shapeRefusal(
    body,
    text,
    SNIPS_KEYS,
    NO_PICTURE,
    NO_DRIVE_SNIP,
    "snip list"
  )
  if (shape !== null) return shape
  if (typeof body.commit !== "string" || !COMMIT.test(body.commit)) {
    return "commit must be the captured commit's 40 hex digits"
  }
  const run = typeof body.run === "string" ? RUN.exec(body.run)?.[1] : undefined
  if (run === undefined) return "run must be the capture's run on GitHub"
  if (name !== `snips-${body.commit}-${run}.json`)
    return "the name must carry the commit and the run"
  if (body.data !== "sample")
    return "data must be sample: a capture shows sample data only"
  if (!Array.isArray(body.unreached)) return "unreached must be a list"
  if (!Array.isArray(body.snips)) return "snips must be a list"
  const seen = new Set<unknown>()
  for (const snip of body.snips) {
    if (!isRecord(snip)) return "each snip must be a record"
    const extra = Object.keys(snip).find((key) => !SNIP_KEYS.has(key))
    if (extra !== undefined) {
      if (PICTURE_KEY.test(extra) || AUDIO_KEY.test(extra)) return NO_PICTURE
      return `${extra} is not part of a snip's record`
    }
    if (typeof snip.id !== "string" || snip.id === "")
      return "each snip must carry its id"
    if (seen.has(snip.id)) return "each snip is listed once"
    seen.add(snip.id)
    const image = snipFileRefusal(snip.image, "image")
    if (image !== null) return image
    if (snip.recording !== undefined) {
      const recording = snipFileRefusal(snip.recording, "recording")
      if (recording !== null) return recording
    }
  }
  return null
}

/**
 * README, "What a put must satisfy": the routine's answer to a pickup is the
 * take, the move it answers and the issue it filed, and nothing else.
 */
export function pickedRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    PICKED_KEYS,
    NO_AUDIO_TAKE,
    NO_DRIVE_TAKE,
    "take picked up"
  )
  if (shape !== null) return shape
  const named = moveNameRefusal(body, name, "picked")
  if (named !== null) return named
  if (typeof body.issue !== "string" || !ISSUE.test(body.issue)) {
    return "issue must be the issue it was filed as, <owner>/<repo>#<n>"
  }
  return null
}

/**
 * The keys of a `some-ui.reflection/1` body: only what the reflections
 * routine reads of a written reflection (paulgsc/some-ui#2174, D2). Any
 * other is refused.
 */
const REFLECTION_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "reflection",
  "session",
  "at",
  "text",
])
const NO_AUDIO_REFLECTION =
  "a reflection carries no audio: a spoken one goes as its transcript"
const NO_DRIVE_REFLECTION = "a reflection names no Drive file"

/**
 * README, "What a put must satisfy": a written reflection is its text, the
 * session it is about and when it was written, and nothing else.
 */
export function reflectionRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    REFLECTION_KEYS,
    NO_AUDIO_REFLECTION,
    NO_DRIVE_REFLECTION,
    "reflection"
  )
  if (shape !== null) return shape
  if (typeof body.reflection !== "string") {
    return "reflection must be the reflection's id"
  }
  if (name !== `reflection-${body.reflection}.json`) {
    return "the name must carry the reflection's id"
  }
  if (typeof body.session !== "string" || !NOTE_REF.test(body.session)) {
    return "session must name the session it is about"
  }
  if (!isInstant(body.at)) return "at must be when it was written"
  if (typeof body.text !== "string" || body.text.trim() === "") {
    return "text must be what was written"
  }
  return null
}

/**
 * The keys of a `some-ui.drama-prompt/1` body: only what the reflections
 * routine reads of the next scene's prompt (paulgsc/some-ui#2174, D2). Any
 * other is refused.
 */
const PROMPT_KEYS: ReadonlySet<string> = new Set(["schema", "prompt", "text"])
const NO_AUDIO_PROMPT =
  "a prompt carries no audio: its scene notes go as their transcripts"
const NO_DRIVE_PROMPT = "a prompt names no Drive file"

/**
 * README, "What a put must satisfy": the next scene's prompt is its stamp
 * and its markdown, and nothing else.
 */
export function promptRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    PROMPT_KEYS,
    NO_AUDIO_PROMPT,
    NO_DRIVE_PROMPT,
    "prompt"
  )
  if (shape !== null) return shape
  if (typeof body.prompt !== "string") {
    return "prompt must be the prompt's stamp"
  }
  if (name !== `${body.prompt}.prompt.json`) {
    return "the name must carry the prompt's stamp"
  }
  if (typeof body.text !== "string" || body.text.trim() === "") {
    return "text must be the prompt"
  }
  return null
}

/** The keys of a `some-ui.drive-takes/1` body; any other is refused. */
const DRIVE_TAKES_KEYS: ReadonlySet<string> = new Set(["schema", "at", "takes"])
/** The keys of each take a `some-ui.drive-takes/1` body lists. */
const DRIVE_TAKE_KEYS: ReadonlySet<string> = new Set(["sha256"])
/** Most takes one list names: far above the Build Journal's, and under MAX_BODY_BYTES at ~78 B each. */
const DRIVE_TAKES_MAX = 10_000
const NO_AUDIO_TAKES =
  "a list of takes carries no audio: Drive and home keep it"
const NO_DRIVE_TAKES = "a list of takes names no Drive file or link"

/** `at` as a list's name carries it: `YYYYMMDDTHHMMSSZ`, in UTC. */
function stampOf(at: string): string {
  return `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`
}

/**
 * README, "What a put must satisfy": the build-journal session's word on
 * which Studio takes Drive holds (paulgsc/some-ui#2401, route a), as the
 * SHA-256 of each recording it found in the takes folder, and when it
 * looked. Nothing else: no audio, no Drive link, name or id.
 */
export function driveTakesRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    DRIVE_TAKES_KEYS,
    NO_AUDIO_TAKES,
    NO_DRIVE_TAKES,
    "list of takes"
  )
  if (shape !== null) return shape
  if (!isInstant(body.at)) return "at must be when Drive's takes were listed"
  if (name !== `drive-takes-${stampOf(String(body.at))}.json`) {
    return "the name must carry when Drive's takes were listed, in UTC"
  }
  const { takes } = body
  if (!Array.isArray(takes)) return "takes must be a list"
  if (takes.length > DRIVE_TAKES_MAX) {
    return `takes may name at most ${DRIVE_TAKES_MAX}`
  }
  const seen = new Set<string>()
  for (const take of takes) {
    if (!isRecord(take)) return "each take must be an object"
    const extra = Object.keys(take).find((key) => !DRIVE_TAKE_KEYS.has(key))
    if (extra !== undefined) {
      if (AUDIO_KEY.test(extra)) return NO_AUDIO_TAKES
      if (DRIVE_KEY.test(extra)) return NO_DRIVE_TAKES
      return `${extra} is not part of a take: only its sha256`
    }
    if (typeof take.sha256 !== "string" || !SHA256_HEX.test(take.sha256)) {
      return "sha256 must be the recording's SHA-256, in lower-case hex"
    }
    if (seen.has(take.sha256)) return "each take is named once"
    seen.add(take.sha256)
  }
  // `JSON.parse` keeps a key given twice by its last value, so a first one
  // (a Drive id, say) would be kept here unread. Every key and value this
  // shape takes is quote-free (checked above), so each is two of the text's
  // `"`: the text as sent holds more only where a key is given twice.
  if (quotes(text) !== quotes(JSON.stringify(body))) {
    return "each key is given once"
  }
  return null
}

/** How many `"` `text` holds. */
function quotes(text: string): number {
  return text.split('"').length - 1
}

/**
 * README, "What a put must satisfy". The routine holds a week to the whole
 * format (`readWeek`, paulgsc/some-ui#2687) before it puts one; home reads
 * only what it records.
 */
export function rustWeekRefusal(
  body: Readonly<Record<string, unknown>>,
  _text: string,
  name: string
): string | null {
  if (typeof body.id !== "string" || !WEEK_ID.test(body.id)) {
    return "id must be the week's, like 2026-w46"
  }
  // `-r2` on is the week revised (RR34, C2564), named for the same week.
  const week = name.replace(/-r(?:[2-9]|[1-9]\d+)\.json$/, ".json")
  return week === `rust-week-${body.id}.json`
    ? null
    : "the name must carry the week's id"
}

/** IW1's id for a question or card (paulgsc/some-ui#2935): a kebab slug, at most 64 characters. */
const TAKE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const TAKE_ID_MAX = 64

/**
 * The ids of `list`'s objects, as home will hold a take's ref to them: each
 * a slug, once each, and never `reserved`. Why not, or `null`.
 */
function takeIdsRefusal(
  list: unknown,
  what: "question" | "card",
  reserved: string | null
): string | null {
  if (!Array.isArray(list)) return `${what}s must be a list`
  const seen = new Set<unknown>()
  for (const item of list.values()) {
    const id: unknown = isRecord(item) ? item.id : undefined
    if (
      typeof id !== "string" ||
      id.length > TAKE_ID_MAX ||
      !TAKE_ID.test(id)
    ) {
      return `each ${what}'s id must be a kebab slug of at most ${TAKE_ID_MAX} characters`
    }
    if (id === reserved) return `no ${what} may be named ${reserved}`
    if (seen.has(id)) return `each ${what}'s id is used once`
    seen.add(id)
  }
  return null
}

/**
 * README, "What a put must satisfy". A week of mock interview the interview
 * week's routine writes (IW4, paulgsc/some-ui#2935), named for its id. Home
 * takes an interview take only by IW1's refs, `<week>:<question>` and
 * `<week>:read:<card>`, so the Worker holds the ids those refs name; the
 * routine holds the rest of the format (`readWeek` in
 * `@some-ui/interview-week`) before it puts one.
 */
export function interviewWeekRefusal(
  body: Readonly<Record<string, unknown>>,
  _text: string,
  name: string
): string | null {
  if (typeof body.id !== "string" || !WEEK_ID.test(body.id)) {
    return "id must be the week's, like 2026-w47"
  }
  if (name !== `interview-week-${body.id}.json`) {
    return "the name must carry the week's id"
  }
  return (
    takeIdsRefusal(body.questions, "question", "read") ??
    takeIdsRefusal(body.cards, "card", null)
  )
}

/** A real step's session's id (#3844): `step-` and the reply's event id. */
const STEP_SESSION_ID = /^step-[A-Za-z0-9_-]{1,64}$/

/**
 * A real step's mock interview session (`some-ui.interview-week/3`, #3844),
 * named `interview-week-<id>.json` for its `step-<outcomeId>`, its ids as a
 * week's, so each take's ref names one.
 */
export function stepSessionRefusal(
  body: Readonly<Record<string, unknown>>,
  _text: string,
  name: string
): string | null {
  if (typeof body.id !== "string" || !STEP_SESSION_ID.test(body.id)) {
    return "id must be the step's session's, like step-mail-18c2f"
  }
  if (name !== `interview-week-${body.id}.json`) {
    return "the name must carry the session's id"
  }
  return (
    takeIdsRefusal(body.questions, "question", "read") ??
    takeIdsRefusal(body.cards, "card", null)
  )
}

/**
 * An essay's script, named `<kind>-<week>.json` for the week it answers, and
 * `-r2` on for a correction: a Rust Rounds essay's (`rust-essay`,
 * `some-ui.rust-essay/1`) or an interview essay's (`interview-essay`,
 * `some-ui.interview-essay/1`, IW6), each by its `week.id` (`EssaySchema` and
 * `InterviewEssaySchema` in `@some-ui/video-render`).
 */
export const essayRefusal =
  (kind: string) =>
  (
    body: Readonly<Record<string, unknown>>,
    _text: string,
    name: string
  ): string | null => {
    const week = isRecord(body.week) ? body.week.id : undefined
    if (typeof week !== "string" || !WEEK_ID.test(week)) {
      return "week.id must be the week's, like 2026-w46"
    }
    return name.replace(/(-r\d+)?\.json$/, "") === `${kind}-${week}`
      ? null
      : "the name must carry the week's id"
  }

/**
 * A cards essay's name in `brief`: `cards-essay-` and its key, a slug
 * and its stamp's day (`CARDS_KEY` in `packages/video-render/src/cards-essay.ts`,
 * which this Worker can't import), at most 110 characters: home puts when it
 * received the file into the key, 18 more, and renders none over 128
 * (paulgsc/server, the `cards_essay_own` view). So a name home would leave as a
 * plain file is refused here, where the routine sees it.
 */
export const CARDS_ESSAY_NAME =
  /^cards-essay-(?=.{12,110}\.json$)[a-z0-9]+(?:-[a-z0-9]+)*-(\d{4}-\d{2}-\d{2})\.json$/

/** A cards essay's cut list (`some-ui.cut-list/2`): its key's day is its stamp's, and it has scenes. */
export function cardsEssayRefusal(
  body: Readonly<Record<string, unknown>>,
  _text: string,
  name: string
): string | null {
  const day = CARDS_ESSAY_NAME.exec(name)?.[1]
  const stamp = isRecord(body.stamp) ? body.stamp.date : undefined
  if (!isCalendarDay(stamp) || stamp !== day) {
    return "stamp.date must be the day the name carries"
  }
  return Array.isArray(body.shots) && body.shots.length > 0
    ? null
    : "shots must be a list of at least one"
}
