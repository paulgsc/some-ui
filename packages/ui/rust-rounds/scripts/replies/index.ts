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
import type { Day, TakesUp } from "@rust-rounds/lib/monday/reply"
import { dayOf, readingAsks, takenUp } from "@rust-rounds/lib/monday/reply"
import { takeOf } from "@rust-rounds/lib/week-play/take-of"
import { TESTING_DATA, transcriptName } from "@some-ui/video-render"
import type { Listed, Mailbox } from "@some-ui/video-render/node"
import { get, list } from "@some-ui/video-render/node"

const ASK_NAME = /^rust-\d{8}T\d{9}Z\.prompt\.json$/

/** How long the published readings may take to answer, and how often they are asked for. */
const ANSWER_MS = 30_000
const TRIES = 2

/** How far the phone's clock may be ahead of the mailbox's. */
const CLOCKS_APART_MS = 24 * 60 * 60 * 1000

async function filesOf(
  mailbox: Mailbox,
  folder: string,
  items: ReadonlyArray<Listed>
): Promise<Array<MailboxFile>> {
  const files: Array<MailboxFile> = []
  for (const item of items)
    files.push({ name: item.name, body: await get(mailbox, folder, item) })
  return files
}

/**
 * The transcripts of the takes `refs` name, newest listed first until each is
 * found: only a transcript's body says what it was said on. None put before
 * the earliest was said is looked at.
 *
 * RPL1: a reply answers the last hearing the mailbox lists of what was said.
 *
 * - **Claim:** each take's transcripts read here hold the one with the
 *   highest number under its note, which `heardByNote` takes.
 * - **Family:** how many hearings of a take are listed, and their order: a
 *   better model's comes after the one before, unless the one before was put
 *   back from the archive, which lists last.
 * - **Proof:** once a take's note is known, each later hearing of it listed is
 *   read too; `index.test.ts`, over every order of one to four hearings.
 */
async function transcriptsOf(
  mailbox: Mailbox,
  refs: ReadonlyArray<string>
): Promise<Array<MailboxFile>> {
  const wanted = new Set(refs)
  const found: Array<MailboxFile> = []
  const said = refs.flatMap((ref) => {
    const of = takeOf(ref)
    return of?.kind === "reading" ? [Date.parse(of.at)] : []
  })
  const since = Math.min(...said) - CLOCKS_APART_MS
  const listed = (await list(mailbox, "transcript")).reverse()
  for (const item of listed) {
    if (wanted.size === 0) break
    // Passed over, never the end: one put back from the archive comes last,
    // with the moment it was first put.
    if (item.putAt !== undefined && Date.parse(item.putAt) < since) continue
    const body = await get(mailbox, "transcript", item)
    const read = TranscriptSchema.safeParse(body)
    if (!read.success || !wanted.delete(read.data.ref ?? "")) continue
    found.push({ name: item.name, body })
    const heard = transcriptName(item.name)
    if (heard === null) continue
    const later = listed.filter(({ name }) => {
      const other = transcriptName(name)
      return other !== null && other.note === heard.note && other.n > heard.n
    })
    found.push(...(await filesOf(mailbox, "transcript", later)))
  }
  return found
}

/** A week's published chapters; none when they aren't there or can't be read. */
async function chaptersOf(week: string): Promise<ReadonlyArray<Chapter>> {
  for (let tries = 0; tries < TRIES; tries += 1)
    try {
      const response = await fetch(`${TESTING_DATA}/${readingsPath(week)}`, {
        signal: AbortSignal.timeout(ANSWER_MS),
      })
      const read = ReadingsFileSchema.safeParse(await response.json())
      if (read.success) return read.data.chapters
    } catch {
      // Ignored: asked once more, and then the day says the chapter is null,
      // which the routine reads at its link instead.
    }
  return []
}

/**
 * The day's reflections as they stand in the mailbox at `now`. A reply may
 * say how some Rust behaves, so a run that can't run a program gives none and
 * refuses none (C2757): with any ask to take up, `rustcRuns` is asked first,
 * and what it throws ends the read, leaving every ask open.
 */
export async function readDay(
  mailbox: Mailbox,
  {
    now,
    takes,
    rustcRuns,
  }: {
    readonly now: Date
    readonly takes: TakesUp
    readonly rustcRuns: () => Promise<unknown>
  }
): Promise<Day> {
  const prompts = await filesOf(
    mailbox,
    "prompt",
    (await list(mailbox, "prompt")).filter(({ name }) => ASK_NAME.test(name))
  )
  const inBrief = await list(mailbox, "brief")
  // An answer's name alone says its ask is answered.
  const answers = inBrief.map(({ name }) => ({ name, body: null }))
  const due = readingAsks(prompts, answers).filter((ask) =>
    takenUp(ask.due, takes, now)
  )
  if (due.length > 0) await rustcRuns()
  const transcripts = await transcriptsOf(
    mailbox,
    due.map(({ ref }) => ref)
  )
  const asked = new Set(due.flatMap(({ ref }) => takeOf(ref)?.week ?? []))
  const weekFiles = await filesOf(
    mailbox,
    "brief",
    inBrief.filter(({ name }) =>
      [...asked].some((week) => name.startsWith(`rust-week-${week}`))
    )
  )
  const weeks = new Map<string, ReadonlyArray<Chapter>>()
  for (const week of asked) weeks.set(week, await chaptersOf(week))
  return dayOf({
    prompts,
    brief: [
      ...answers.filter(({ name }) => !name.startsWith("rust-week-")),
      ...weekFiles,
    ],
    transcripts,
    chapters: (week) => weeks.get(week) ?? [],
    now,
    takes,
  })
}
