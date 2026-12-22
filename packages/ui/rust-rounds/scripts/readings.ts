import { setTimeout } from "node:timers/promises"
/**
 * What the week's readings reach outside the run for (RR39, RR40;
 * paulgsc/some-ui#4153, #4156): each source page as it answers now, and the
 * readings already published in `paulgsc/testing`. It only reads: the
 * routine pushes the week's file there itself.
 */
import { isDeepStrictEqual } from "node:util"
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import {
  ReadingsFileSchema,
  readingsPath,
} from "@rust-rounds/lib/formats/chapter"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type {
  Pages,
  SourcePage,
  TicketReadings,
} from "@rust-rounds/lib/monday/reader"
import { NO_PAGES, pagesOf } from "@rust-rounds/lib/monday/reader"
import { TESTING_DATA } from "@some-ui/video-render"
import { fail } from "@some-ui/video-render/node"
import { JSDOM } from "jsdom"

/** How long a page may take to answer. */
const ANSWER_MS = 30_000

/** How long to leave a page before asking again. */
const RETRY_MS = 3000

type Answer =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly status: number | null; readonly why: string }

/** What `url` answers, asked once more when the first try got no answer or a busy one. */
async function ask(url: string): Promise<Answer> {
  let answer: Answer = { ok: false, status: null, why: "" }
  for (const wait of [0, RETRY_MS]) {
    await setTimeout(wait)
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(ANSWER_MS),
      })
      if (response.ok) return { ok: true, text: await response.text() }
      const { status } = response
      answer = { ok: false, status, why: `it answered ${status}` }
      if (status !== 429 && status < 500) break
    } catch (error) {
      const cause = error instanceof Error ? (error.cause ?? error) : error
      const why = cause instanceof Error ? cause.message : String(cause)
      answer = { ok: false, status: null, why }
    }
  }
  return answer
}

async function sourcePage(url: string): Promise<SourcePage> {
  const answer = await ask(url)
  return answer.ok
    ? { kind: "page", doc: new JSDOM(answer.text).window.document }
    : { kind: "no-answer", why: answer.why }
}

/** The pages these tickets' readings are copied from. */
export async function sourcePages(
  tickets: ReadonlyArray<TicketReadings>,
  week: string | null
): Promise<Pages> {
  // `finish` refuses every reading of an earlier week: nothing to fetch.
  if (week === null || week < READINGS_FROM) return NO_PAGES
  const answered = new Map<string, SourcePage>()
  for (const url of pagesOf(tickets)) answered.set(url, await sourcePage(url))
  return (url) => answered.get(url) ?? NO_PAGES(url)
}

/**
 * `week`'s readings as published now, or null when there are none. The host
 * serves a file up to five minutes old, so each read asks under an address
 * of its own.
 */
async function published(
  week: string
): Promise<{ file: ReadingsFile | null } | { why: string }> {
  const answer = await ask(
    `${TESTING_DATA}/${readingsPath(week)}?at=${Date.now()}`
  )
  if (!answer.ok)
    return answer.status === 404 ? { file: null } : { why: answer.why }
  try {
    return { file: ReadingsFileSchema.parse(JSON.parse(answer.text)) }
  } catch {
    return { why: "it isn't a week's readings" }
  }
}

/** `week`'s published readings, for a ticket's to join; stops the run when they can't be read, so none is dropped. */
export async function publishedReadings(
  week: string
): Promise<ReadingsFile | null> {
  if (week < READINGS_FROM) return null
  const read = await published(week)
  return "file" in read
    ? read.file
    : fail([
        `${readingsPath(week)} in paulgsc/testing couldn't be read (${read.why}): run again`,
      ])
}

/** Whether `file` is what is published, said for the summary. */
export async function publishedLine(file: ReadingsFile): Promise<string> {
  const read = await published(file.week)
  const path = readingsPath(file.week)
  return "file" in read && isDeepStrictEqual(read.file, file)
    ? `${path}: published`
    : `${path}: not published yet ("${"why" in read ? read.why : "paulgsc/testing holds another, or none"}"); push it, since the phone can't open the week's readings until it is there`
}
