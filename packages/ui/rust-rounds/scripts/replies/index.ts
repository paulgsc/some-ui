/**
 * What the replies to a day's reflections read outside the run (RR40,
 * paulgsc/some-ui#4156): the asks, the weeks they are about and what home
 * heard, from the Jobs mailbox, and what was read, from where it is
 * published. `lib/monday/reply` decides what each comes to.
 */
import type { Chapter } from "@rust-rounds/lib/formats/chapter"
import {
  ReadingsFileSchema,
  readingsPath,
} from "@rust-rounds/lib/formats/chapter"
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"
import { TranscriptSchema } from "@rust-rounds/lib/monday/record"
import type { Day } from "@rust-rounds/lib/monday/reply"
import { dayOf, readingAsks } from "@rust-rounds/lib/monday/reply"
import { takeOf } from "@rust-rounds/lib/week-play/take-of"
import { TESTING_DATA } from "@some-ui/video-render"
import type { Mailbox } from "@some-ui/video-render/node"
import { get, list } from "@some-ui/video-render/node"

const ASK_NAME = /^rust-\d{8}T\d{9}Z\.prompt\.json$/
const BRIEF_NAME = /^rust-(?:week|answer)-/

/** How long the published readings may take to answer. */
const ANSWER_MS = 30_000

async function filesOf(
  mailbox: Mailbox,
  folder: string,
  name: RegExp
): Promise<Array<MailboxFile>> {
  const files: Array<MailboxFile> = []
  for (const item of await list(mailbox, folder))
    if (name.test(item.name))
      files.push({ name: item.name, body: await get(mailbox, folder, item) })
  return files
}

/**
 * The transcripts of the takes `refs` name, newest first until each is
 * found: only a transcript's body says what it was said on, and a better
 * model's comes after the one before.
 */
async function transcriptsOf(
  mailbox: Mailbox,
  refs: ReadonlyArray<string>
): Promise<Array<MailboxFile>> {
  const wanted = new Set(refs)
  const found: Array<MailboxFile> = []
  for (const item of (await list(mailbox, "transcript")).reverse()) {
    if (wanted.size === 0) break
    const body = await get(mailbox, "transcript", item)
    const read = TranscriptSchema.safeParse(body)
    if (!read.success || !wanted.delete(read.data.ref ?? "")) continue
    found.push({ name: item.name, body })
  }
  return found
}

/** A week's published chapters; none when they aren't there or can't be read. */
async function chaptersOf(week: string): Promise<ReadonlyArray<Chapter>> {
  try {
    const response = await fetch(`${TESTING_DATA}/${readingsPath(week)}`, {
      signal: AbortSignal.timeout(ANSWER_MS),
    })
    const read = ReadingsFileSchema.safeParse(await response.json())
    return read.success ? read.data.chapters : []
  } catch {
    // Ignored: a reply can rest on the reading's link and title alone, and
    // the day says the chapter is null.
    return []
  }
}

/** The day's reflections as they stand in the mailbox at `now`. */
export async function readDay(mailbox: Mailbox, now: Date): Promise<Day> {
  const prompts = await filesOf(mailbox, "prompt", ASK_NAME)
  const brief = await filesOf(mailbox, "brief", BRIEF_NAME)
  const due = readingAsks(prompts, brief).filter(
    (ask) => Date.parse(ask.due) <= now.getTime()
  )
  const transcripts = await transcriptsOf(
    mailbox,
    due.map(({ ref }) => ref)
  )
  const weeks = new Map<string, ReadonlyArray<Chapter>>()
  for (const { ref } of due) {
    const week = takeOf(ref)?.week
    if (week !== undefined && !weeks.has(week))
      weeks.set(week, await chaptersOf(week))
  }
  return dayOf({
    prompts,
    brief,
    transcripts,
    chapters: (week) => weeks.get(week) ?? [],
    now,
  })
}
