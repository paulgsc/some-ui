/**
 * What a livestream's frames and words must not show (#3969, LSR1–LSR4 in
 * `docs/conversation-essays.md`, "A livestream as a source"). The owner's
 * raw OBS recording is a new source kind for the conversation essays, and
 * most of it is sensitive: this module reads what OCR saw on a sampled
 * frame, and what the transcript heard, and names each thing the redaction
 * checklist covers, with where it is.
 *
 * It is pure, and it only finds. `./stream-redaction` turns the finds into
 * blurs and mutes, and fails closed on what it could not read.
 *
 * Kinds, a closed union (`FIND_KINDS`), each from the owner's checklist on
 * #3969:
 *
 * - `email`, `token`, `url-id`, `ip`, `phone-number`: deny patterns over a
 *   line's text (item 4, 5 and 3's numbers);
 * - `private`: a term the owner lists in their own private file, never in
 *   the repo (home's hostnames, the Wi-Fi's name, other people's names);
 * - `notification`, `call`: words only a phone's notification banner, its
 *   shade or a call screen shows (items 1 and 2), which blur the whole
 *   phone mirror when one is named, since the rest of a banner is unread;
 * - `env`: a terminal line that prints an environment variable or a
 *   credential (item 6);
 * - `record`: any word inside a region the owner's app screens show their
 *   records in that isn't the app's own chrome (item 7, decision 2):
 *   unknown text there is the owner's, so it is blurred;
 * - `doubtful`: a word OCR read with low confidence, which may be any of the
 *   above read badly (a 720p download's small text): blurred, failing closed.
 */

import { NUMERAL, tokenized } from "./heard"
import { STREAM_POLICY } from "./stream-policy"

/** A box in the source frame, in pixels. */
export type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A word OCR read, with its box and confidence (0 to 100). */
export type OcrWord = {
  readonly text: string
  readonly box: Box
  readonly conf: number
}

/** A line OCR read: its words, left to right. */
export type OcrLine = { readonly words: ReadonlyArray<OcrWord> }

/** What the scan looks for. */
export const FIND_KINDS = [
  "email",
  "token",
  "url-id",
  "ip",
  "phone-number",
  "private",
  "notification",
  "call",
  "env",
  "record",
  "doubtful",
] as const
export type FindKind = (typeof FIND_KINDS)[number]

/** The kinds a deny pattern finds in any text, seen or heard. */
const PATTERN_KINDS = [
  "email",
  "token",
  "url-id",
  "ip",
  "phone-number",
  "env",
] as const satisfies ReadonlyArray<FindKind>
type PatternKind = (typeof PATTERN_KINDS)[number]

/**
 * The deny patterns, each global so every match in a line is found. Broad
 * on purpose: a false find costs a blur, a missed one a leak.
 */
const DENY_PATTERNS: Readonly<Record<PatternKind, RegExp>> = {
  email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu,
  // Known key shapes, a JWT, a private key's header, any long run of
  // key-like characters with both letters and digits, and any run of 32 hex
  // digits or more (a commit's id is blurred too: fail closed).
  token:
    /\b(?:gh[pousr]_\w{16,}|github_pat_\w{20,}|sk-[\w-]{16,}|xox[abposr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}|(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{24,}|[0-9a-f]{32,}|\d{4}(?:[ -]?\d{4}){3})\b|-{3,}\s*BEGIN[A-Z ]*PRIVATE KEY|\bPRIVATE KEY\b/giu,
  // A web address whose path or query carries an id (a segment with a digit
  // and six or more characters, or any query), any address with a scheme
  // other than the web's (a database's, with its credentials), and any
  // address on localhost.
  "url-id":
    /\b(?:https?:\/\/|www\.)?[\w-]+(?:\.[\w-]+)+(?:\/[\w.~%-]*)*(?:\/(?=[\w-]*\d)[\w-]{6,}|\?\S+)\S*|\b(?!https?:)[a-z][\w+.-]*:\/\/\S+|\blocalhost(?::\d+)?\S*/giu,
  // An IPv4 address (a digit OCR may read as l, I or O), an IPv6 one in
  // full or with `::`.
  ip: /\b(?:[\dlIoO]{1,3}\.){3}[\dlIoO]{1,3}(?::\d+)?\b|\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4})?\b|::(?:[0-9a-f]{1,4}:){0,5}[0-9a-f]{1,4}\b/giu,
  // A run of digits with separators: any country's number, read by
  // `phoneSpans`.
  "phone-number": /[+(]?\d[\d\s().\-\u2013\u2014]*\d/gu,
  env: /\b[A-Z][A-Z0-9_]{2,}=\S+|\b(?:export|set)\s+[A-Z][A-Z0-9_]{2,}\b|\$\{?[A-Z][A-Z0-9_]{2,}\}?|\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S+/giu,
}

/**
 * Whether a run is a date: year, month and day (2026-12-15) or day, month
 * and year either way round (15.12.2026, 12-15-2026), with one date
 * separator between them and a month and day that exist: eight digits. A
 * shorter date ("12-06-13", "2013-07") may be a sign-in code, and a grouping
 * alone ("12 34 5678", "482 913") is a number.
 */
function dateShaped(run: string): boolean {
  const t = run.trim()
  const month = (n: number): boolean => n >= 1 && n <= 12
  const day = (n: number): boolean => n >= 1 && n <= 31
  const ymd = /^(\d{4})([-.])(\d{2})\2(\d{2})$/u.exec(t)
  if (ymd !== null) return month(Number(ymd[3])) && day(Number(ymd[4]))
  const dmy = /^(\d{2})([-.])(\d{2})\2(\d{4})$/u.exec(t)
  if (dmy !== null) {
    const a = Number(dmy[1])
    const b = Number(dmy[3])
    return (month(a) && day(b)) || (day(a) && month(b))
  }
  return false
}

/**
 * The numbers in one run of digits and separators, by character span within
 * it, failing closed: a run of `digitsLeast` digits or more is blurred whole,
 * however its groups split it (two numbers side by side, one dialled from
 * abroad, "9123 4567", a sign-in code "482 913", a number said digit by
 * digit), so no number's tail is
 * ever left over. A date is the one run left alone; a clock's colons end a
 * run.
 */
function phoneSpans(run: string): ReadonlyArray<{
  readonly from: number
  readonly to: number
}> {
  const digits = run.replace(/\D/gu, "").length
  return digits >= STREAM_POLICY.digitsLeast && !dateShaped(run)
    ? [{ from: 0, to: run.length }]
    : []
}

/** Whether an IPv4-shaped match is an address: four parts and at least four real digits. */
const ipShaped = (m: string): boolean =>
  m.includes(":") || m.replace(/\D/gu, "").length >= 4

/**
 * Words only a phone's notification banner or shade shows (Android's), and
 * those only a call screen shows. A line holding one is a find.
 */
const SCREEN_WORDS: Readonly<
  Record<"notification" | "call", ReadonlyArray<RegExp>>
> = {
  notification: [
    /[•*·]\s*now\b/iu,
    /[•*·]\s*\d+\s*[smhdw]\b/iu,
    /[•*·]\s*yesterday\b/iu,
    /\breply\b/iu,
    /\bmark as read\b/iu,
    /\bclear all\b/iu,
    /\bnotifications?\b/iu,
    /\bnew messages?\b/iu,
    /\b\d+\s*new\b/iu,
    /\bsilent\b.*\bnotifications?\b/iu,
  ],
  call: [
    /\bincoming call\b/iu,
    /\bdecline\b/iu,
    /\banswer\b.*\bdecline\b|\bdecline\b.*\banswer\b/iu,
    /\bongoing call\b/iu,
    /\bcalling\b/iu,
    /\bhang up\b/iu,
    /\bmissed call\b/iu,
    /\bvoice ?mail\b/iu,
  ],
}

/** The regions a recording's frame is read by: the owner's layout, named once per recording. */
export type Regions = {
  /** The mirrored phone, blurred whole on a notification or a call. */
  readonly phone?: Box
  /** The owner's webcam, left out of where the picture changes: its motion is never text. */
  readonly webcam?: Box
  /** Where the owner's app screens show records; unknown text there is blurred. */
  readonly records?: ReadonlyArray<Box>
}

/**
 * Why a setup's webcam box can't be used on a `frame` of that size, or null
 * when it can: it must lie inside the frame, take at most `webcamMostShare`
 * of it, and overlap neither the phone nor a records region, since what it
 * covers is never scored for changes.
 */
export function webcamRefusal(
  regions: Regions,
  frame: { readonly width: number; readonly height: number }
): string | null {
  const cam = regions.webcam
  if (cam === undefined) return null
  if (
    cam.x < 0 ||
    cam.y < 0 ||
    right(cam) > frame.width ||
    bottom(cam) > frame.height
  )
    return "the setup's webcam box lies outside the frame"
  if (
    cam.width * cam.height >
    STREAM_POLICY.webcamMostShare * frame.width * frame.height
  )
    return "the setup's webcam box takes too much of the frame"
  if (
    [regions.phone, ...(regions.records ?? [])].some(
      (r) => r !== undefined && overlaps(cam, r)
    )
  )
    return "the setup's webcam box overlaps the phone or a records region"
  return null
}

/** What the owner lists in their own private file, on their computer only. */
export type PrivateTerms = {
  /** Home's hostnames, the Wi-Fi's name, other people's names: matched in any case. */
  readonly terms: ReadonlyArray<string>
  /** Words an app screen's chrome shows (tabs, buttons), never a record. */
  readonly chrome: ReadonlyArray<string>
}

/** A thing found: its kind, and where (a box on a frame, or a span of words heard). */
export type FrameFind = { readonly kind: FindKind; readonly box: Box }
export type HeardFind = {
  readonly kind: FindKind
  readonly startMs: number
  readonly endMs: number
}

export const right = (b: Box): number => b.x + b.width
export const bottom = (b: Box): number => b.y + b.height

/** The smallest box holding every box. */
export function union(boxes: ReadonlyArray<Box>): Box | null {
  const [first, ...rest] = boxes
  if (first === undefined) return null
  let x0 = first.x
  let y0 = first.y
  let x1 = right(first)
  let y1 = bottom(first)
  for (const b of rest) {
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, right(b))
    y1 = Math.max(y1, bottom(b))
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** Whether `b`'s center lies inside `region`. */
const inside = (b: Box, region: Box): boolean => {
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  return (
    cx >= region.x &&
    cx <= right(region) &&
    cy >= region.y &&
    cy <= bottom(region)
  )
}

/** Whether two boxes share any area. */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a)

/** The area two boxes share, in pixels. */
export const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y))

/** Whether at least `mostlyShare` of `a`'s area lies inside `b`. */
export const mostlyInside = (a: Box, b: Box): boolean => {
  const shared = overlapArea(a, b)
  return shared > 0 && shared >= STREAM_POLICY.mostlyShare * a.width * a.height
}

/**
 * The share of `box` that the union of `covers` hides: where covers overlap
 * each other, their shared area counts once.
 */
export function coveredShare(box: Box, covers: ReadonlyArray<Box>): number {
  const clipped = covers
    .map((c) => ({
      x0: Math.max(box.x, c.x),
      x1: Math.min(right(box), right(c)),
      y0: Math.max(box.y, c.y),
      y1: Math.min(bottom(box), bottom(c)),
    }))
    .filter((c) => c.x0 < c.x1 && c.y0 < c.y1)
  const xs = [...new Set(clipped.flatMap((c) => [c.x0, c.x1]))].sort(
    (a, b) => a - b
  )
  let area = 0
  for (let i = 0; i + 1 < xs.length; i += 1) {
    const x0 = xs[i] ?? 0
    const x1 = xs[i + 1] ?? 0
    const ys = clipped
      .filter((c) => c.x0 <= x0 && c.x1 >= x1)
      .map((c) => [c.y0, c.y1] as const)
      .sort((a, b) => a[0] - b[0])
    let tall = 0
    let reach = -Infinity
    for (const [y0, y1] of ys) {
      const from = Math.max(y0, reach)
      if (y1 > from) tall += y1 - from
      reach = Math.max(reach, y1)
    }
    area += (x1 - x0) * tall
  }
  return area / Math.max(1, box.width * box.height)
}

/** Whether two boxes are the same box. */
export const sameBox = (a: Box, b: Box): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** Whether all of `a` lies inside `b`. */
export const wholly = (a: Box, b: Box): boolean =>
  a.x >= b.x && a.y >= b.y && right(a) <= right(b) && bottom(a) <= bottom(b)

/** The kinds a split into tokens hides: what has no space inside it. */
const JOINED_KINDS: ReadonlySet<FindKind> = new Set<FindKind>([
  "token",
  "email",
  "url-id",
])

/** A token OCR may have split a key into: six or more key characters with a digit. */
const keyish = (w: string): boolean => /^(?=.*\d)[\w-]{6,}$/u.test(w)

/** A key's opening fragment: a known key prefix, or four or more capitals and digits. */
const keyStart = (w: string): boolean =>
  /^(?:AKIA|ASIA|gh[pousr]_|github_pat_|sk-|xox[abposr]-|AIza|eyJ)/u.test(w) ||
  /^[A-Z0-9]{4,}$/u.test(w)

/**
 * A line's words with no space where OCR split one thing: between two
 * key-like tokens ("deadbeef00112233 44556677aabbccdd"), and around an `@`,
 * a `.` or a `/` ("robin@ example.com"). Elsewhere a space stays, so
 * ordinary words are not run together into a long token. Where each word
 * starts in the text.
 */
function joinedOf(line: OcrLine): {
  readonly text: string
  readonly starts: ReadonlyArray<number>
} {
  const starts: Array<number> = []
  let text = ""
  line.words.forEach((w, i) => {
    const before = line.words[i - 1]?.text
    const glue =
      before !== undefined &&
      (((keyish(before) || keyStart(before)) && keyish(w.text)) ||
        // An address split after its @, before its domain's dot.
        /@[^.\s]*$/u.test(before) ||
        /[@./]$/u.test(before) ||
        /^[@./]/u.test(w.text))
    if (i > 0 && !glue) text += " "
    starts.push(text.length)
    text += w.text
  })
  return { text, starts }
}

/** A line's text, and where each word's characters start in it. */
function textOf(line: OcrLine): {
  readonly text: string
  readonly starts: ReadonlyArray<number>
} {
  const starts: Array<number> = []
  let text = ""
  for (const w of line.words) {
    if (text.length > 0) text += " "
    starts.push(text.length)
    text += w.text
  }
  return { text, starts }
}

/** The words a match from `from` to `to` (characters) touches. */
function wordsAt(
  line: OcrLine,
  starts: ReadonlyArray<number>,
  from: number,
  to: number
): ReadonlyArray<OcrWord> {
  return line.words.filter((w, i) => {
    const s = starts[i] ?? 0
    return s < to && s + w.text.length > from
  })
}

/** Each match of each deny pattern in `text`, by kind and character span. */
function denied(text: string): ReadonlyArray<{
  readonly kind: PatternKind
  readonly from: number
  readonly to: number
}> {
  return PATTERN_KINDS.flatMap((kind) =>
    [...text.matchAll(DENY_PATTERNS[kind])].flatMap(
      (m): ReadonlyArray<{ kind: PatternKind; from: number; to: number }> => {
        if (kind === "phone-number")
          return phoneSpans(m[0]).map((p) => ({
            kind,
            from: m.index + p.from,
            to: m.index + p.to,
          }))
        return kind !== "ip" || ipShaped(m[0])
          ? [{ kind, from: m.index, to: m.index + m[0].length }]
          : []
      }
    )
  )
}

/**
 * Each private term in `text`, by character span, in any case and whatever
 * spaces or marks split it ("oak box", "oak-box", "oakbox" alike).
 */
function privateIn(
  text: string,
  terms: ReadonlyArray<string>
): ReadonlyArray<{ readonly from: number; readonly to: number }> {
  const at: Array<number> = []
  let compact = ""
  for (const [i, ch] of [...text].entries())
    if (/[\p{L}\p{N}]/u.test(ch)) {
      compact += ch.toLowerCase()
      at.push(i)
    }
  return terms.flatMap((t) => {
    const needle = normalized(t)
    if (needle.length === 0) return []
    const found: Array<{ from: number; to: number }> = []
    for (
      let i = compact.indexOf(needle);
      i >= 0;
      i = compact.indexOf(needle, i + 1)
    ) {
      const from = at[i]
      const last = at[i + needle.length - 1]
      if (from !== undefined && last !== undefined)
        found.push({ from, to: last + 1 })
    }
    return found
  })
}

/** A word as two readings of it are compared: its letters and digits alone, in lower case. */
export const normalized = (w: string): string =>
  w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/**
 * What a sampled frame shows that the checklist covers: every line OCR read,
 * checked against the deny patterns, the owner's private terms, the phone's
 * screens and the records regions. A notification or call find covers the
 * whole phone when one is named.
 */
export function findsInFrame(
  lines: ReadonlyArray<OcrLine>,
  regions: Regions,
  own: PrivateTerms
): ReadonlyArray<FrameFind> {
  const chrome = new Set(own.chrome.map(normalized))
  return lines.flatMap((line) => {
    const { text, starts } = textOf(line)
    const at = (from: number, to: number): Box | null =>
      union(wordsAt(line, starts, from, to).map((w) => w.box))
    const whole = union(line.words.map((w) => w.box))
    if (whole === null) return []
    const finds: Array<FrameFind> = []
    for (const d of denied(text)) {
      const box = at(d.from, d.to)
      if (box !== null) finds.push({ kind: d.kind, box })
    }
    // A key or address OCR split into tokens ("deadbeef… deadbeef…") is read
    // again with the line's words joined, for the kinds a space ends.
    const joined = joinedOf(line)
    for (const d of denied(joined.text))
      if (JOINED_KINDS.has(d.kind)) {
        const box = union(
          wordsAt(line, joined.starts, d.from, d.to).map((w) => w.box)
        )
        const again = finds.some(
          (f) => f.kind === d.kind && box !== null && sameBox(f.box, box)
        )
        if (box !== null && !again) finds.push({ kind: d.kind, box })
      }
    for (const p of privateIn(text, own.terms)) {
      const box = at(p.from, p.to)
      if (box !== null) finds.push({ kind: "private", box })
    }
    for (const kind of ["notification", "call"] as const)
      if (SCREEN_WORDS[kind].some((re) => re.test(text)))
        finds.push({
          kind,
          // Any word of the line on the phone blurs the whole phone: a
          // banner's line may be read joined with the desktop beside it.
          box:
            regions.phone !== undefined &&
            line.words.some(
              (w) => regions.phone !== undefined && inside(w.box, regions.phone)
            )
              ? regions.phone
              : whole,
        })
    const owners = line.words.filter(
      (w) =>
        normalized(w.text) !== "" &&
        !chrome.has(normalized(w.text)) &&
        (regions.records ?? []).some((r) => inside(w.box, r))
    )
    const records = union(owners.map((w) => w.box))
    if (records !== null) finds.push({ kind: "record", box: records })
    for (const w of line.words)
      if (
        w.conf < STREAM_POLICY.minConfidence &&
        normalized(w.text).length >= STREAM_POLICY.doubtfulLetters
      )
        finds.push({ kind: "doubtful", box: w.box })
    return finds
  })
}

/** A digit said as a word, for "double nine". */
const DIGIT_WORDS: Readonly<Record<string, string>> = {
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
}

/** How many times "double" and "triple" say the digit after them. */
const REPEATS: Readonly<Record<string, number>> = { double: 2, triple: 3 }

/**
 * Heard words as the text a pattern reads: "at" and "dot" between words said
 * as `@` and `.`, numbers said as words as digits, and the words around an
 * `@` or a `.`, and runs of digits, joined without a space, so an address or
 * a number split into tokens (`robin` `@example.com`) reads whole. Each
 * word's start in the text, by index.
 */
function spokenText(raw: ReadonlyArray<string>): {
  readonly text: string
  readonly starts: ReadonlyArray<number>
  readonly said: ReadonlyArray<string>
  /** Each word's last word of the number it begins, else itself. */
  readonly reach: ReadonlyArray<number>
} {
  // A number said in words (`one ninety two`, `twelve thirty four`, `oh`)
  // as its digits on its first word, the rest of its words empty: the
  // essays' own reading of spoken numbers (`tokenized`).
  const numbers = new Map<number, string>()
  const reach = raw.map((_, i) => i)
  for (const t of tokenized(raw.map((w) => w.replace(/^oh$/iu, "zero"))))
    if (
      NUMERAL.test(t.word) &&
      raw.slice(t.first, t.last + 1).some((w) => !/\d/u.test(w))
    )
      for (let k = t.first; k <= t.last; k++) {
        numbers.set(k, k === t.first ? t.word : "")
        if (k === t.first) reach[k] = t.last
      }
  // "double nine", "triple oh": the digit said that many times.
  raw.forEach((w, i) => {
    const times = REPEATS[w.toLowerCase()]
    const next =
      DIGIT_WORDS[raw[i + 1]?.toLowerCase().replace(/[^a-z]/gu, "") ?? ""]
    if (times !== undefined && next !== undefined) {
      numbers.set(i, next.repeat(times))
      numbers.set(i + 1, "")
      reach[i] = i + 1
    }
  })
  const said = raw.map((w, i) => {
    const bare = w.toLowerCase().replace(/[^a-z]/gu, "")
    const between = i > 0 && i < raw.length - 1
    if (between && bare === "at") return "@"
    if (between && bare === "dot") return "."
    return numbers.get(i) ?? w.replace(/[,!?]+$/u, "")
  })
  const glues = (a: string, b: string): boolean =>
    /[@.]$/u.test(a) ||
    /^[@.]/u.test(b) ||
    (/^\d+$/u.test(a) && /^\d+$/u.test(b))
  const starts: Array<number> = []
  let text = ""
  let before: string | undefined
  for (const w of said) {
    if (w !== "") {
      if (before !== undefined && !glues(before, w)) text += " "
      before = w
    }
    starts.push(text.length)
    text += w
  }
  return { text, starts, said, reach }
}

/**
 * What the transcript heard that the checklist covers: a deny pattern or a
 * private term over a run of words, by the span of the words it touches.
 */
export function findsInWords(
  words: ReadonlyArray<{
    readonly text: string
    readonly startMs: number
    readonly endMs: number
  }>,
  own: PrivateTerms
): ReadonlyArray<HeardFind> {
  const { text, starts, said, reach } = spokenText(words.map((w) => w.text))
  const line: OcrLine = {
    words: words.map((w, i) => ({
      text: said[i] ?? w.text,
      box: {
        x: w.startMs,
        y: 0,
        // A number said over several words spans them all.
        width: Math.max(
          1,
          (words[reach[i] ?? i]?.endMs ?? w.endMs) - w.startMs
        ),
        height: 1,
      },
      conf: 100,
    })),
  }
  const spanOf = (
    from: number,
    to: number
  ): { startMs: number; endMs: number } | null => {
    const box = union(wordsAt(line, starts, from, to).map((w) => w.box))
    return box === null ? null : { startMs: box.x, endMs: box.x + box.width }
  }
  return [
    ...denied(text).flatMap((d) => {
      const s = spanOf(d.from, d.to)
      return s === null ? [] : [{ kind: d.kind, ...s }]
    }),
    ...privateIn(text, own.terms).flatMap((p) => {
      const s = spanOf(p.from, p.to)
      return s === null ? [] : [{ kind: "private" as const, ...s }]
    }),
  ]
}

/** Words, or the marks put in their place, joined: runs of one mark read once. */
export const joinMarked = (parts: ReadonlyArray<string>): string =>
  parts.filter((p, i) => !(p.startsWith("[") && p === parts[i - 1])).join(" ")

/**
 * A frame's lines as text with every word a find covers replaced by its
 * kind, `[email]`: what a session may read of a frame (LSR3), never the words
 * themselves. The finds are the whole frame's, so a banner's cover over the
 * phone takes its preview line too.
 */
export function redactedLines(
  lines: ReadonlyArray<OcrLine>,
  regions: Regions,
  own: PrivateTerms
): ReadonlyArray<string> {
  const finds = findsInFrame(lines, regions, own)
  return lines.map((line) =>
    joinMarked(
      line.words.map((w) => {
        const f = finds.find((x) => mostlyInside(w.box, x.box))
        return f === undefined ? w.text : `[${f.kind}]`
      })
    )
  )
}

/**
 * Each heard word, or the kind of the find that covers it, `[phone-number]`,
 * as `redactedLines`. The finds are read over all the words given, so a
 * number said across two speakers' runs is found whole; a word covers a find
 * when their times meet at all, a word heard with no length included.
 */
export function redactedWords(
  words: ReadonlyArray<{
    readonly text: string
    readonly startMs: number
    readonly endMs: number
  }>,
  own: PrivateTerms
): ReadonlyArray<string> {
  const finds = findsInWords(words, own)
  return words.map((w) => {
    const f = finds.find((x) => w.startMs <= x.endMs && w.endMs >= x.startMs)
    return f === undefined ? w.text : `[${f.kind}]`
  })
}
