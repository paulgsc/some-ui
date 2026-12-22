/**
 * The week's reader (RR39, paulgsc/some-ui#4153): each reading a ticket
 * points at becomes one chapter, a Markdown file of its own, so its link
 * opens on it (C2752). The model names the passage and says it in plain
 * words; code copies the passage from the source's page (`./source-page`),
 * counts the minutes, writes the attribution and finds the chapter on Drive.
 */
import type { Reading, ReadingValues } from "@rust-rounds/lib/formats/reading"
import {
  READING_MINUTES_MOST,
  READING_SOURCES,
} from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM, weekNumber } from "@rust-rounds/lib/formats/week-id"
import { copyPassage } from "@rust-rounds/lib/monday/source-page"
import type { WeekTicketValues } from "@rust-rounds/lib/monday/values"
import { assertNever } from "@some-ui/core-utils"
import { wordCount } from "@some-ui/video-render"

/** A page of a source as it answered, or why there is none. */
export type SourcePage =
  | { readonly kind: "page"; readonly doc: Document }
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

/** The most words of a source one chapter quotes: a passage, never the page (policy, C771). */
const PASSAGE_WORDS_MOST = 400

/** A page's address without its anchor, as it is fetched. */
const pageOf = (url: string): string => url.split("#")[0] ?? url

const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z\d]+/g, "-")
    .replace(/^-|-$/g, "")
    .split("-")
    .reduce((slug, word) =>
      slug.length + word.length < 48 ? `${slug}-${word}` : slug
    )
    .slice(0, 48)

const minutesOf = (text: string): number =>
  Math.max(1, Math.ceil(wordCount(text) / WORDS_A_MINUTE))

/** The chapter reading `n` (from 1) of a ticket becomes, and its minutes; or why it can't. */
function chapterOf(
  reading: ReadingValues,
  week: string,
  ticket: TicketReadings,
  n: number,
  page: SourcePage
):
  | { ok: true; chapter: Chapter; minutes: number }
  | { ok: false; why: string } {
  if (page.kind === "no-answer")
    return { ok: false, why: `${reading.url} doesn't answer: ${page.why}` }
  const copied = copyPassage(page.doc, reading.url, reading.passage)
  if (!copied.ok) return copied
  const words = wordCount(copied.markdown)
  if (words > PASSAGE_WORDS_MOST)
    return {
      ok: false,
      why: `its passage is ${words} words; at most ${PASSAGE_WORDS_MOST}, so end it sooner`,
    }
  const minutes = minutesOf(`${copied.markdown}\n${reading.plain}`)
  if (minutes > READING_MINUTES_MOST)
    return {
      ok: false,
      why: `its chapter takes ${minutes} minutes; at most ${READING_MINUTES_MOST}, so shorten its passage or plain`,
    }
  const source = READING_SOURCES[reading.source]
  const text = [
    `# ${reading.what}`,
    `Rust Rounds, week ${weekNumber(week)} · ${ticket.id}, ${ticket.title} · about ${minutes} min`,
    `**Why this, for this question:** ${reading.why}`,
    "## The passage",
    copied.markdown.replace(/^/gm, "> ").replace(/ +$/gm, ""),
    `From [${source.name}](${reading.url}): ${reading.part}. By ${source.by}, under [${source.licence}](${source.terms}).`,
    "## In plain words",
    reading.plain.trim(),
  ].join("\n\n")
  return {
    ok: true,
    chapter: {
      name: `${week}-${ticket.id.toLowerCase()}-${n}-${slugOf(reading.what)}.md`,
      text: `${text}\n`,
    },
    minutes,
  }
}

/** Each page the tickets' readings are copied from, once. */
export const pagesOf = (
  tickets: ReadonlyArray<TicketReadings>
): ReadonlyArray<string> => [
  ...new Set(
    tickets.flatMap(({ readings = [] }) => readings.map((r) => pageOf(r.url)))
  ),
]

/** Every chapter the tickets' readings become, but those that can't. */
export const chaptersOf = (
  tickets: ReadonlyArray<TicketReadings>,
  week: string,
  page: Library["page"]
): ReadonlyArray<Chapter> =>
  tickets.flatMap((ticket) =>
    (ticket.readings ?? []).flatMap((reading, i) => {
      const built = chapterOf(
        reading,
        week,
        ticket,
        i + 1,
        page(pageOf(reading.url))
      )
      return built.ok ? [built.chapter] : []
    })
  )

/**
 * A ticket's readings as the week holds them, each passage copied from its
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
  const held = given.flatMap((reading, i): Array<Reading> => {
    const at = `week: ${ticket.id}'s reading ${i + 1} ("${reading.what}")`
    const { passage: _span, plain: _inTheChapter, ...rest } = reading
    const built = chapterOf(
      reading,
      week,
      ticket,
      i + 1,
      library.page(pageOf(reading.url))
    )
    if (!built.ok) {
      problems.push(`${at}: ${built.why}`)
      return []
    }
    const { chapter, minutes } = built
    const found = library.onDrive(chapter)
    switch (found.kind) {
      case "held": {
        return [{ ...rest, minutes, chapter: found.url }]
      }
      case "missing": {
        problems.push(
          `${at}: Drive holds no ${chapter.name} with these words; put reader/${chapter.name} there once nothing else is listed`
        )
        return []
      }
      case "without": {
        return [{ ...rest, minutes }]
      }
      default: {
        return assertNever(found)
      }
    }
  })
  // Each one left out already says why.
  return held.length > 0 ? held : undefined
}
