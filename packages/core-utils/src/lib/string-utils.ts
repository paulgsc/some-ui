import { fnv1a } from "./seeded-random"

/**
 * `1 session`, `3 sessions`: a count with its noun, plural past one; an
 * irregular plural is passed (`counted(n, "entry", "entries")`).
 */
export function counted(n: number, noun: string, plural = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : plural}`
}

/** `a`, `a and b`, `a, b and c`: items as a sentence lists them. */
export function listed(items: ReadonlyArray<string>): string {
  if (items.length <= 1) return items.join("")
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`
}

/** "1st", "2nd", "23rd", "111th": a place as a person reads it. */
export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  const suffix = ["th", "st", "nd", "rd"][n % 10] ?? "th"
  return `${n}${suffix}`
}

/** "12.4 KB": a byte count as a person reads it. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** `audio/webm;codecs=opus` -> `webm`: a MIME type's subtype, for a file name. */
export function extensionOf(mimeType: string): string {
  return mimeType.split(/[/;]/)[1] ?? "bin"
}

export const getAcronymFromString = (str: string): string =>
  (str.trim().match(/\b(\w)/g) ?? [""]).join("").toUpperCase()

/** Whether `text` names `term` as a whole word or phrase, ignoring case. */
export function mentionsWord(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu"
  ).test(text)
}

/**
 * `value` as JSON with every object's keys in order and its `undefined`
 * members left out, so two spellings of one value compare equal.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value)
      .filter(([, member]) => member !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, member]) => `${JSON.stringify(key)}:${canonicalJson(member)}`)
      .join(",")}}`
  }
  return value === undefined ? "null" : JSON.stringify(value)
}

/**
 * A bounded fingerprint of `value` as JSON: its canonical JSON's length and
 * FNV-1a. Two values that say the same have one, whatever order their keys
 * are in. To tell what changed, never to vouch for it: it is no digest.
 */
export function fingerprintOf(value: unknown): string {
  const json = canonicalJson(value)
  return `${String(json.length)}:${String(fnv1a(json))}`
}

/**
 * `text` for a link, whatever text it is: `encodeURIComponent` throws on half
 * a character, which a text cut to a length by its units may end or begin
 * with, and the screen that draws the link goes with it. Such a half is read
 * as U+FFFD, the mark for a character that can't be read.
 *
 * ML1 (promise, Change-Kind: defect, #4555 gate 9):
 * - Claim: a link made with this carries any words: a ready reply's
 *   (`mailtoOf`), an address's alone (`mailtoAddress`), a search of my takes,
 *   an idea's topic or keyword.
 * - Family: where half a character stands (the end, the start, between
 *   whole ones, both halves the wrong way round) × which half × which part of
 *   the link holds it (the address, the subject, the body) × the way in (a
 *   ready reply, an address alone, a takes search, an idea entry).
 * - Proof: `__tests__/string-utils.test.ts` and `__tests__/owed-task.test.ts`.
 */
export const encodeText = (text: string): string =>
  encodeURIComponent(text.replace(/\p{Surrogate}/gu, "\uFFFD"))
