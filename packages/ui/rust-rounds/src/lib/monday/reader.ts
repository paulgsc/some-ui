/**
 * The week's readings (RR39, RR40; paulgsc/some-ui#4153, #4156): each
 * reading a ticket points at becomes a chapter of the week's published file
 * (`lib/formats/chapter`), which the phone opens (C2753). The model names
 * the passage and says it in plain words; code copies the passage from the
 * source's page (`./source-page`), counts the minutes and writes the
 * attribution.
 */
import type { Chapter } from "@rust-rounds/lib/formats/chapter"
import type { Reading, ReadingValues } from "@rust-rounds/lib/formats/reading"
import {
  READING_MINUTES_MOST,
  READING_SOURCES,
} from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import { copyPassage } from "@rust-rounds/lib/monday/source-page"
import type { WeekTicketValues } from "@rust-rounds/lib/monday/values"
import { wordCount } from "@some-ui/video-render"

/** A page of a source as it answered. */
export type SourcePage =
  | { readonly kind: "page"; readonly doc: Document }
  /** It answered that there is no such page: the link is wrong. */
  | { readonly kind: "wrong"; readonly why: string }
  /** The source couldn't be reached: no fault of the link's. */
  | { readonly kind: "away"; readonly why: string }

/** What this reads of a ticket as the model writes it. */
export type TicketReadings = Pick<WeekTicketValues, "id" | "readings">

/** Reads the sources' pages, and gathers the chapters made from them. */
export type Reader = {
  readonly page: (url: string) => SourcePage
  readonly chapters: Array<Chapter>
  /** Each reading the week goes without, its page out of reach or past reading. */
  readonly leftOut: Array<string>
}

/** Every page a reading may be copied from, by its address without an anchor. */
export type Pages = Reader["page"]

/** Reads no page: for a week that points at none. */
export const NO_PAGES: Pages = () => ({
  kind: "wrong",
  why: "it wasn't asked for",
})

/** A quick reader's pace over prose and code. */
const WORDS_A_MINUTE = 200

/** The most words of a source one chapter quotes: a passage, never the page (policy, C771). */
const PASSAGE_WORDS_MOST = 400

/** A page's address without its anchor, as it is fetched. */
const pageOf = (url: string): string => url.split("#")[0] ?? url

/** Each page the tickets' readings are copied from, once. */
export const pagesOf = (
  tickets: ReadonlyArray<TicketReadings>
): ReadonlyArray<string> => [
  ...new Set(
    tickets.flatMap(({ readings = [] }) => readings.map((r) => pageOf(r.url)))
  ),
]

/** The chapter reading `n` (from 1) of `ticket` becomes, and its minutes; or why it can't. */
function chapterOf(
  reading: ReadingValues,
  ticket: string,
  n: number,
  page: Exclude<SourcePage, { kind: "away" }>
):
  | { ok: true; chapter: Chapter; minutes: number }
  | { ok: false; why: string } {
  if (page.kind === "wrong")
    return { ok: false, why: `${reading.url}: ${page.why}` }
  const copied = copyPassage(page.doc, reading.url, reading.passage)
  if (!copied.ok) return copied
  const quoted = copied.passage
    .map((block) => (block.kind === "code" ? block.code : block.text))
    .join("\n")
  const words = wordCount(quoted)
  if (words > PASSAGE_WORDS_MOST)
    return {
      ok: false,
      why: `its passage is ${words} words; at most ${PASSAGE_WORDS_MOST}, so end it sooner`,
    }
  const minutes = Math.max(
    1,
    Math.ceil(wordCount([quoted, ...reading.plain].join("\n")) / WORDS_A_MINUTE)
  )
  if (minutes > READING_MINUTES_MOST)
    return {
      ok: false,
      why: `its chapter takes ${minutes} minutes; at most ${READING_MINUTES_MOST}, so shorten its passage or plain`,
    }
  const source = READING_SOURCES[reading.source]
  return {
    ok: true,
    chapter: {
      id: `${ticket.toLowerCase()}-${n}`,
      what: reading.what,
      passage: [...copied.passage],
      credit: `${source.name}: ${reading.part}. By ${source.by}, under ${source.licence} (${source.terms}).`,
      url: reading.url,
      plain: reading.plain,
    },
    minutes,
  }
}

/**
 * A ticket's readings as the week holds them, each passage copied from its
 * source and each chapter added to the reader's; or `undefined`, with a
 * problem for each thing wrong.
 */
export function readingsOf(
  ticket: TicketReadings,
  week: string,
  reader: Reader,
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
    const at = `${ticket.id}'s reading ${i + 1} ("${reading.what}")`
    const page = reader.page(pageOf(reading.url))
    // A source that is down never holds a week back.
    if (page.kind === "away") {
      reader.leftOut.push(`${at}: ${reading.url}: ${page.why}`)
      return []
    }
    const { passage: _span, plain: _inTheChapter, ...rest } = reading
    let built: ReturnType<typeof chapterOf>
    try {
      built = chapterOf(reading, ticket.id, i + 1, page)
    } catch (error) {
      // Nor does one whose page is nested deeper than the stack holds. Any
      // other throw is a fault of ours, never said to be the page's.
      if (!(error instanceof RangeError)) throw error
      reader.leftOut.push(
        `${at}: ${reading.url}: it can't be read: ${error.message}`
      )
      return []
    }
    if (!built.ok) {
      problems.push(`week: ${at}: ${built.why}`)
      return []
    }
    reader.chapters.push(built.chapter)
    return [{ ...rest, minutes: built.minutes, chapter: built.chapter.id }]
  })
  // Each one left out already says why.
  return held.length > 0 ? held : undefined
}
