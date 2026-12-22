/**
 * The week's reader (RR39, paulgsc/some-ui#4153): each reading a ticket
 * points at becomes one chapter, a Markdown file of its own, so its link
 * opens on it (C2752). The model writes the passage and what it says in plain
 * words; code holds the passage to the source's page, counts the minutes,
 * writes the attribution and finds the chapter on Drive.
 *
 * The passage is held to the section its link names: every word of it, in
 * order, between that anchor and the next heading. White space, backticks,
 * the shape of quotation marks and a list's marks are all that may differ.
 */
import type { Reading, ReadingValues } from "@rust-rounds/lib/formats/reading"
import {
  READING_MINUTES_MOST,
  READING_SOURCES,
} from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM, weekNumber } from "@rust-rounds/lib/formats/week-id"
import type { WeekTicketValues } from "@rust-rounds/lib/monday/values"
import { assertNever } from "@some-ui/core-utils"
import { wordCount } from "@some-ui/video-render"

/** A page of a source as it answered: its HTML, or why there is none. */
export type SourcePage =
  | { readonly kind: "page"; readonly html: string }
  | { readonly kind: "no-answer"; readonly why: string }

/** What this reads of a ticket as the model writes it. */
export type TicketReadings = Pick<WeekTicketValues, "id" | "title" | "readings">

/** One chapter: its file's name and its Markdown. */
export type Chapter = { readonly name: string; readonly text: string }

/** What Drive holds of a chapter: its page there, or nothing with those bytes. */
type ChapterOnDrive =
  | { readonly kind: "held"; readonly url: string }
  | { readonly kind: "missing" }
  /** This run was told to go without Drive: readings open the source. */
  | { readonly kind: "without" }

/** What `finish` and `fold` check a ticket's readings against. */
export type Library = {
  readonly page: (url: string) => SourcePage
  readonly onDrive: (chapter: Chapter) => ChapterOnDrive
}

/** Reads no page and holds no chapter: for a week that points at none. */
export const NO_LIBRARY: Library = {
  page: () => ({ kind: "no-answer", why: "it wasn't asked for" }),
  onDrive: () => ({ kind: "missing" }),
}

/** A quick reader's pace over prose and code. */
const WORDS_A_MINUTE = 200

/** The fewest words a passage has: fewer could be found on any page. */
const PASSAGE_WORDS_LEAST = 12

/** The most words of a source one chapter quotes: a passage, never the page (policy, C771). */
const PASSAGE_WORDS_MOST = 400

/** A page's address without its anchor, as it is fetched. */
const pageOf = (url: string): string => url.split("#")[0] ?? url

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

const decoded = (text: string): string =>
  text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi,
    (whole, hex?: string, decimal?: string, name?: string) =>
      hex !== undefined
        ? String.fromCodePoint(Number.parseInt(hex, 16))
        : decimal !== undefined
          ? String.fromCodePoint(Number(decimal))
          : (ENTITIES[name ?? ""] ?? whole)
  )

/** What is compared: white space as one space, no backticks, one shape of quotation mark. */
const comparable = (text: string): string =>
  text
    .replace(/`/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()

/** What a page shows that is not its words: hidden lines, labels, marks and footnote numbers. */
const ASIDES =
  /<(script|style)\b.*?<\/\1>|<span class="boring">.*?<\/span>|<a\b[^>]*class="(?:rule-link|tooltip|doc-anchor)".*?<\/a>|<sup class="footnote-reference".*?<\/sup>/gis

/** A tag that ends a line of the page, so the words on each side of it are apart. */
const BREAKS =
  /<\/?(?:p|li|ul|ol|div|h[1-6]|pre|tr|td|th|br|blockquote|section|dt|dd)\b[^>]*>/gi

/** The words a reader sees in `html`. */
const seen = (html: string): string =>
  decoded(
    html
      .replace(ASIDES, "")
      .replace(BREAKS, " ")
      .replace(/<[^>]*>/g, "")
  )

/** The next heading, or item, that has an address of its own. */
const NEXT_SECTION = /<(?:h[1-6]|section)\b[^>]*\bid="/i

/** `html` up to its next heading. */
function untilNextSection(html: string): string {
  const end = html.search(NEXT_SECTION)
  return end === -1 ? html : html.slice(0, end)
}

/** `anchor` as an `id` may spell it: rustdoc's are percent-encoded, mdBook's are not. */
function idsOf(anchor: string): ReadonlyArray<string> {
  try {
    return [anchor, decodeURIComponent(anchor)]
  } catch {
    return [anchor]
  }
}

/**
 * The part of `html` that `url` opens on: from its anchor to the next
 * heading, or with none, the page's own opening, from its title. Null when it
 * names an anchor the page hasn't.
 */
function sectionOf(html: string, url: string): string | null {
  const anchor = url.split("#")[1] ?? ""
  if (anchor === "") {
    const main = html.slice(Math.max(0, html.indexOf("<main")))
    return untilNextSection(main.slice(main.indexOf("</h1>") + 1))
  }
  for (const id of idsOf(anchor)) {
    const at = html.indexOf(`id="${id}"`)
    if (at !== -1)
      return untilNextSection(html.slice(html.indexOf(">", at) + 1))
  }
  return null
}

/** Whether `words` holds `quoted` whole, neither end of it inside a longer word. */
function holds(words: string, quoted: string): boolean {
  const splits = (at: number): boolean =>
    /^\w\w$/.test(words.slice(Math.max(0, at - 1), at + 1))
  for (
    let at = words.indexOf(quoted);
    at !== -1;
    at = words.indexOf(quoted, at + 1)
  )
    if (!splits(at) && !splits(at + quoted.length)) return true
  return false
}

/** A fence alone on its line, with at most its language: Markdown's, not the source's. */
const FENCE = /^```[\w,-]*[ \t]*$/

/** A list item's own mark. */
const LIST_MARK = /^\s*(?:[-*]|\d+\.)\s+/

/** `passage` without the Markdown it may add: its fences, and list marks outside them. */
function quotedOf(passage: string): string {
  let fenced = false
  return passage
    .split("\n")
    .map((line) => {
      if (FENCE.test(line)) {
        fenced = !fenced
        return ""
      }
      return fenced ? line : line.replace(LIST_MARK, "")
    })
    .join("\n")
}

/** Why `passage` isn't what `url` opens on, or null when it is. */
export function passageProblem(
  passage: string,
  url: string,
  page: SourcePage
): string | null {
  if (page.kind === "no-answer") return `${url} doesn't answer: ${page.why}`
  const section = sectionOf(page.html, url)
  if (section === null)
    return `${pageOf(url)} has no #${url.split("#")[1] ?? ""}; link a heading that is there`
  const quoted = quotedOf(passage)
  if (quoted.includes("```"))
    return "its passage has a fence that isn't alone on its line"
  const words = wordCount(quoted)
  if (words < PASSAGE_WORDS_LEAST || words > PASSAGE_WORDS_MOST)
    return `its passage is ${words} words; quote ${PASSAGE_WORDS_LEAST} to ${PASSAGE_WORDS_MOST}`
  return holds(comparable(seen(section)), comparable(quoted))
    ? null
    : `its passage isn't in the section ${url} opens on; copy it from there word for word, with nothing left out`
}

const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z\d]+/g, "-")
    .replace(/^-|-$/g, "")
    .replace(/^(.{1,48})(?:-.*)?$/, "$1")

const minutesOf = (text: string): number =>
  Math.max(1, Math.ceil(wordCount(text) / WORDS_A_MINUTE))

/** The chapter reading `n` (from 1) of a ticket becomes, and its minutes. */
function chapterOf(
  reading: ReadingValues,
  week: string,
  ticket: TicketReadings,
  n: number
): { chapter: Chapter; minutes: number } {
  const source = READING_SOURCES[reading.source]
  const minutes = minutesOf(`${reading.passage}\n${reading.plain}`)
  const text = [
    `# ${reading.what}`,
    `Rust Rounds, week ${weekNumber(week)} · ${ticket.id}, ${ticket.title} · about ${minutes} min`,
    `**Why this, for this question:** ${reading.why}`,
    "## The passage",
    reading.passage
      .trim()
      .split("\n")
      .map((line) => `> ${line}`.trimEnd())
      .join("\n"),
    `From [${source.name}](${reading.url}): ${reading.part}. By ${source.by}, under [${source.licence}](${source.terms}).`,
    "## In plain words",
    reading.plain.trim(),
  ].join("\n\n")
  return {
    chapter: {
      name: `${week}-${ticket.id.toLowerCase()}-${n}-${slugOf(reading.what)}.md`,
      text: `${text}\n`,
    },
    minutes,
  }
}

/** What the tickets' readings need of the world: each page once, and each chapter. */
export function readerNeeds(
  tickets: ReadonlyArray<TicketReadings>,
  week: string
): { pages: ReadonlyArray<string>; chapters: ReadonlyArray<Chapter> } {
  const all = tickets.flatMap((ticket) =>
    (ticket.readings ?? []).map((reading, i) => ({ reading, ticket, n: i + 1 }))
  )
  return {
    pages: [...new Set(all.map(({ reading }) => pageOf(reading.url)))],
    chapters: all.map(
      ({ reading, ticket, n }) => chapterOf(reading, week, ticket, n).chapter
    ),
  }
}

/**
 * A ticket's readings as the week holds them, each passage found in its
 * source and each chapter found on Drive; or `undefined`, with a problem for
 * each thing wrong.
 */
export function readingsOf(
  ticket: TicketReadings,
  week: string,
  library: Library,
  problems: Array<string>
): Array<Reading> | undefined {
  const given = ticket.readings
  if (week < READINGS_FROM) {
    if (given !== undefined)
      problems.push(
        `week: ${ticket.id}: readings start with ${READINGS_FROM}, for phones from before them; leave them out`
      )
    return undefined
  }
  if (given === undefined) {
    problems.push(
      `week: ${ticket.id} points at no reading; give it at least one`
    )
    return undefined
  }
  return given.map((reading, i) => {
    const at = `week: ${ticket.id}'s reading ${i + 1} ("${reading.what}")`
    const { passage, plain: _inTheChapter, ...rest } = reading
    const { chapter, minutes } = chapterOf(reading, week, ticket, i + 1)
    const wrong = passageProblem(
      passage,
      reading.url,
      library.page(pageOf(reading.url))
    )
    if (wrong !== null) problems.push(`${at}: ${wrong}`)
    if (minutes > READING_MINUTES_MOST)
      problems.push(
        `${at}: its chapter takes ${minutes} minutes; at most ${READING_MINUTES_MOST}, so shorten its passage or plain`
      )
    const held = library.onDrive(chapter)
    switch (held.kind) {
      case "held": {
        return { ...rest, minutes, chapter: held.url }
      }
      case "missing": {
        problems.push(
          `${at}: Drive holds no ${chapter.name} with these words; put reader/${chapter.name} there once nothing else is listed`
        )
        return { ...rest, minutes }
      }
      case "without": {
        return { ...rest, minutes }
      }
      default: {
        return assertNever(held)
      }
    }
  })
}
