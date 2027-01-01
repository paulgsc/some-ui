/**
 * Whether the draft of a public issue written from a note I said with Speak
 * keeps to what may be public (#4724): it repeats no five of my words in a row, or three in Korean,
 * and names no company or job of my Jobs record. The reflections run puts each
 * draft through it before it files one (`packages/ui/topik/ROUTINE.md`, part F).
 *
 * What it can't tell: a person, a place or a company my record doesn't hold,
 * a company by a short form that isn't its first word, or by that word written small,
 * a name run into another word or spelled in another script, a sum, and a private
 * thing said in other words. Those stay the run's to keep out.
 */
import { z } from "zod"

import { nameForms, wordsOf } from "./company-name"
import { parseWith, type Parsed, text } from "./shared"
import type { SpokenNote } from "./spoken"

const DraftSchema = z.strictObject({ title: text, body: text })
export type Draft = z.infer<typeof DraftSchema>

export function parseDraft(raw: string): Parsed<Draft> {
  return parseWith(DraftSchema, "an issue's title and body", raw)
}

/** Policy: this many of my words in a row are my words, not the run's. */
const RUN = 5
/** The same where one is Korean, whose words carry more each. */
const KOREAN_RUN = 3
/** A company's name is looked for over at most this many words of the draft. */
const NAME_WORDS = 6
/** A company's first word, shorter than this, names it only where it is all capitals. */
const FIRST_WORD = 4

const HANGUL = /\p{Script=Hangul}/u

/** One word of a text, folded, and whether it is written as a name is. */
type Word = {
  readonly word: string
  readonly isNamed: boolean
  readonly isCapitals: boolean
}

/** `text`'s words, each without its "'s". */
const spelled = (words: string): ReadonlyArray<Word> =>
  [
    ...words.replaceAll("&", " and ").matchAll(/[\p{L}\p{M}\p{N}'’]+/gu),
  ].flatMap(([raw]) =>
    wordsOf(raw.replace(/['’]s$/iu, "")).map((word) => ({
      word,
      isNamed: /\p{Lu}|^['’]*\p{N}/u.test(raw) || HANGUL.test(raw),
      isCapitals: /^[\p{Lu}\p{N}]+$/u.test(raw.replace(/['’]s$/iu, "")),
    }))
  )

/** The words of `words` from each place on, `size` of them. */
const windows = (
  words: ReadonlyArray<Word>,
  size: number
): ReadonlyArray<ReadonlyArray<Word>> =>
  words.slice(size - 1).map((_, i) => words.slice(i, i + size))

const joined = (words: ReadonlyArray<Word>, by: string): string =>
  words.map(({ word }) => word).join(by)

/** The place of the first window that `is`, from 1; `null` for none. */
function placeOf(
  words: ReadonlyArray<Word>,
  sizes: ReadonlyArray<number>,
  is: (run: ReadonlyArray<Word>) => boolean
): number | null {
  const places = sizes.flatMap((size) => {
    const at = windows(words, size).findIndex(is)
    return at === -1 ? [] : [at + 1]
  })
  return places.length === 0 ? null : Math.min(...places)
}

/** What my Jobs record names: companies by their forms, and jobs' titles by their words. */
export type JobNames = {
  readonly companies: ReadonlySet<string>
  /** Each company's first word. */
  readonly firstWords: ReadonlySet<string>
  readonly titles: ReadonlySet<string>
}

/**
 * Every company and title anywhere in home's Jobs index: under those keys,
 * and in each fingerprint, `company|title|place`.
 */
export function jobNamesIn(index: unknown): JobNames {
  const companies = new Set<string>()
  const firstWords = new Set<string>()
  const titles = new Set<string>()
  const company = (name: string): void => {
    for (const form of nameForms(name)) companies.add(form)
    const first = wordsOf(name).find((word) => word !== "the") ?? ""
    if (first.length > 1) firstWords.add(first)
  }
  const title = (name: string): void => {
    const words = wordsOf(name)
    // One word ("Engineer") names no job.
    if (words.length > 1) titles.add(words.join(" "))
  }
  const walk = (value: unknown, key: string): void => {
    if (typeof value === "string") {
      const [first, second, third, ...more] = value.split("|")
      if (third !== undefined && more.length === 0) {
        company(first ?? "")
        title(second ?? "")
      } else if (key === "company") company(value)
      else if (key === "title") title(value)
    } else if (Array.isArray(value)) {
      for (const one of value) walk(one, key)
    } else if (typeof value === "object" && value !== null) {
      for (const [name, member] of Object.entries(value)) walk(member, name)
    }
  }
  walk(index, "")
  return { companies, firstWords, titles }
}

/** Whether these words of a draft are a company my record names. */
function isCompany(run: ReadonlyArray<Word>, names: JobNames): boolean {
  const whole = joined(run, "")
  const [only, ...more] = run
  if (only === undefined) return false
  if (names.companies.has(whole)) return true
  if (more.length > 0) return false
  if (HANGUL.test(whole))
    // A particle follows a name with no space, whatever script the name is in.
    return [...names.companies, ...names.firstWords].some(
      (name) => name.length > 1 && whole.startsWith(name)
    )
  const one = whole.replace(/s$/u, "")
  if (names.companies.has(one)) return true
  // Its first word alone is often a word of its own: a name only where the
  // draft writes it as one, and a short one only all in capitals.
  return (
    (whole.length >= FIRST_WORD ? only.isNamed : only.isCapitals) &&
    (names.firstWords.has(whole) || names.firstWords.has(one))
  )
}

/**
 * What keeps `draft` from being filed, empty when nothing does. Each says
 * where in the draft it is, by its words, and never what it found, so nothing
 * I said or applied to reaches a log.
 */
export function draftFindings(
  draft: Draft,
  note: Pick<SpokenNote, "heard" | "ref">,
  names: JobNames
): ReadonlyArray<string> {
  const said = spelled(note.heard)
  // Three or four words said are mine as a whole; fewer could be anyone's.
  const size = Math.max(3, Math.min(RUN, said.length))
  const long = new Set(windows(said, size).map((run) => joined(run, " ")))
  const korean = new Set(
    windows(said, KOREAN_RUN)
      .filter((run) => run.some(({ word }) => HANGUL.test(word)))
      .map((run) => joined(run, " "))
  )
  const sizes = Array.from({ length: NAME_WORDS }, (_, i) => i + 1)
  const titleSizes = [
    ...new Set([...names.titles].map((title) => title.split(" ").length)),
  ]
  const ids = note.ref.split(":").filter((part) => /\d/.test(part))
  return (["title", "body"] as const).flatMap((part) => {
    const words = spelled(draft[part])
    const found: Array<string> = []
    const say = (at: number | null, what: string): void => {
      if (at !== null) found.push(`${part}, from word ${String(at)}: ${what}`)
    }
    const isMine = (run: ReadonlyArray<Word>): boolean =>
      [long, korean].some((mine) => mine.has(joined(run, " ")))
    say(
      // A note too short to have a run is mine only when it is all there is.
      said.length > 0 && joined(words, " ") === joined(said, " ")
        ? 1
        : placeOf(words, [size, KOREAN_RUN], isMine),
      "these are words of the note, in a row. Say it in your own."
    )
    say(
      placeOf(words, sizes, (run) => isCompany(run, names)),
      "this reads as a company in my Jobs record. Leave it out, or use another word."
    )
    say(
      placeOf(
        words,
        titleSizes,
        (run) =>
          (run.length > 2 || run.every(({ isNamed }) => isNamed)) &&
          names.titles.has(joined(run, " "))
      ),
      "this reads as a job in my Jobs record. Leave it out."
    )
    if (ids.some((id) => draft[part].includes(id)))
      found.push(`${part}: it has an id of my record. Name the screen instead.`)
    return found
  })
}
