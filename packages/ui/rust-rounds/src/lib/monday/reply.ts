/**
 * The replies to a day's reflections on readings (RR40, paulgsc/some-ui#4156;
 * C2755, C2757), the on-call routine's code around the one thing the model writes.
 *
 * - `dayOf` reads the `reading` asks that are unanswered and taken up now
 *   (`takenUp`: those due, or every one on Monday), and lays
 *   out each with what the owner said, what they read, and the whole ticket it
 *   was read beside, whose results a reply must not give away, so the model
 *   looks nothing up. What can't have a reply is said with why: a reflection home
 *   heard no words in or couldn't make out, or one on a reading its week doesn't hold, is refused;
 *   one home hasn't heard yet, or whose week this build can't see, waits,
 *   with no answer: home starts the routine again a couple of times, and
 *   Monday's run takes up any still waiting.
 * - `answersOf` turns the model's replies into the answers to put: `replied`
 *   with the words for each, and `refused` for the rest. No other outcome is
 *   ever written for such an ask.
 */
import type { Chapter } from "@rust-rounds/lib/formats/chapter"
import { answerFile, answerName } from "@rust-rounds/lib/monday/answer"
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"
import { briefWeeks, newerRevisions } from "@rust-rounds/lib/monday/bundle"
import { heardByNote, TranscriptSchema } from "@rust-rounds/lib/monday/record"
import {
  AskStampSchema,
  ReplyValuesSchema,
} from "@rust-rounds/lib/monday/values"
import { takeOf } from "@rust-rounds/lib/week-play/take-of"
import { z } from "zod"

/** An ask for a reply, as home puts it in `prompt` (`apps/mailbox`, C2561). */
const ReadingAskSchema = z.object({
  schema: z.literal("some-ui.rust-ask/1"),
  prompt: AskStampSchema,
  ask: z.literal("reading"),
  due: z.iso.datetime({ offset: true }),
  ref: z.string().min(1),
})
type ReadingAsk = z.infer<typeof ReadingAskSchema>

/** One reflection to reply to, with everything a reply rests on. */
const ReflectionSchema = z.object({
  ask: AskStampSchema,
  week: z.string(),
  /** The ticket whole, its forks, program and exercises: what a reply gives nothing of away. */
  ticket: z.looseObject({ id: z.string() }),
  reading: z.object({
    /** Where in the ticket it is read. */
    for: z.unknown(),
    what: z.string(),
    part: z.string(),
    why: z.string(),
    url: z.string(),
    /** The passage and its plain words as the owner read them; null when they aren't published. */
    chapter: z.unknown(),
  }),
  said: z.string(),
})

export const DaySchema = z.object({
  /** When the asks were read: the moment every answer carries, so writing them again changes none already put. */
  asOf: z.iso.datetime(),
  /** Each reflection owed a reply now, the earliest due first. */
  due: z.array(ReflectionSchema),
  /** Asks that can have no reply, each with the note its answer carries. */
  refused: z.array(z.object({ ask: AskStampSchema, note: z.string() })),
  /** Asks that get no answer yet, and why. */
  waiting: z.array(z.object({ ask: AskStampSchema, why: z.string() })),
  /** How many are left for the run at their time. */
  later: z.int(),
})
export type Day = z.infer<typeof DaySchema>

/** Which unanswered asks a run takes up: those whose time has come, or every one, as Monday's does (C2757). */
export type TakesUp = "due" | "every"

/** Whether a run at `now` takes up an ask due at `due`. */
export const takenUp = (due: string, takes: TakesUp, now: Date): boolean =>
  takes === "every" || Date.parse(due) <= now.getTime()

/** The asks for a reply in `prompts` that `brief` holds no answer to; any other file is passed over. */
export const readingAsks = (
  prompts: ReadonlyArray<MailboxFile>,
  brief: ReadonlyArray<MailboxFile>
): ReadonlyArray<ReadingAsk> => {
  const names = new Set(brief.map(({ name }) => name))
  return prompts.flatMap(({ name, body }) => {
    const read = ReadingAskSchema.safeParse(body)
    return read.success &&
      name === `${read.data.prompt}.prompt.json` &&
      !names.has(answerName(read.data.prompt))
      ? [read.data]
      : []
  })
}

type Standing =
  | { readonly is: "due"; readonly reflection: Day["due"][number] }
  | { readonly is: "refused"; readonly note: string }
  | { readonly is: "waiting"; readonly why: string }

export function dayOf({
  prompts,
  brief,
  transcripts,
  chapters,
  now,
  takes = "due",
}: {
  readonly prompts: ReadonlyArray<MailboxFile>
  readonly brief: ReadonlyArray<MailboxFile>
  readonly transcripts: ReadonlyArray<MailboxFile>
  /** A week's published chapters; none when they can't be read. */
  readonly chapters: (week: string) => ReadonlyArray<Chapter>
  readonly now: Date
  readonly takes?: TakesUp
}): Day {
  const held = briefWeeks(brief)
  const newer = new Set(newerRevisions(held).map(({ week }) => week))

  const standingOf = ({ prompt, ref }: ReadingAsk): Standing => {
    const of = takeOf(ref)
    if (of?.kind !== "reading")
      return { is: "refused", note: "its ref isn't a reflection's" }
    const week = held.weeks.get(of.week)?.week
    if (week === undefined)
      return {
        is: "waiting",
        why: `brief holds no ${of.week} this build reads`,
      }
    const ticket = week.tickets.find(({ id }) => id === of.ticket)
    const reading = ticket?.readings?.[of.n - 1]
    if (ticket === undefined || reading === undefined)
      // A revision this build can't read may hold it.
      return newer.has(of.week)
        ? {
            is: "waiting",
            why: `${of.week} has a newer revision than this build reads; pull main and run again`,
          }
        : { is: "refused", note: "its week holds no such reading" }
    const [heard] = heardByNote(
      transcripts.filter(({ body }) => {
        const read = TranscriptSchema.safeParse(body)
        return read.success && read.data.ref === ref
      })
    ).values()
    if (heard === undefined)
      return { is: "waiting", why: "home hasn't heard it yet" }
    if (heard.hearing !== "heard")
      return {
        is: "refused",
        note:
          heard.hearing === "silent"
            ? "home heard no words in it"
            : "home couldn't make it out",
      }
    return {
      is: "due",
      reflection: {
        ask: prompt,
        week: of.week,
        ticket,
        reading: {
          for: reading.for,
          what: reading.what,
          part: reading.part,
          why: reading.why,
          url: reading.url,
          chapter:
            chapters(of.week).find(({ id }) => id === reading.chapter) ?? null,
        },
        said: heard.text,
      },
    }
  }

  const asks = [...readingAsks(prompts, brief)].sort(
    (a, b) =>
      Date.parse(a.due) - Date.parse(b.due) || (a.prompt < b.prompt ? -1 : 1)
  )
  const day: Day = {
    asOf: now.toISOString(),
    due: [],
    refused: [],
    waiting: [],
    later: 0,
  }
  for (const ask of asks) {
    if (!takenUp(ask.due, takes, now)) {
      day.later += 1
      continue
    }
    const standing = standingOf(ask)
    if (standing.is === "due") day.due.push(standing.reflection)
    else if (standing.is === "refused")
      day.refused.push({ ask: ask.prompt, note: standing.note })
    else day.waiting.push({ ask: ask.prompt, why: standing.why })
  }
  return day
}

/** The answers to put for `day`, from the model's `replies`; or every problem at once. */
export function answersOf(
  day: Day,
  input: unknown
):
  | { readonly ok: true; readonly files: ReadonlyArray<MailboxFile> }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> } {
  const parsed = ReplyValuesSchema.safeParse(input)
  if (!parsed.success)
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (issue) => `reply.${issue.path.join(".")}: ${issue.message}`
      ),
    }
  const { replies } = parsed.data
  const problems = [
    ...day.due.flatMap(({ ask }) => {
      const given = replies.filter((each) => each.ask === ask).length
      return given === 1 ? [] : [`${ask} has ${given} replies; give it one`]
    }),
    ...replies.flatMap(({ ask }) =>
      day.due.some((each) => each.ask === ask)
        ? []
        : [`${ask} isn't owed a reply; leave it out`]
    ),
  ]
  if (problems.length > 0) return { ok: false, problems }
  const at = new Date(day.asOf)
  return {
    ok: true,
    files: [
      ...replies.map(({ ask, reply }) =>
        answerFile(ask, at, { outcome: "replied", reply })
      ),
      ...day.refused.map(({ ask, note }) =>
        answerFile(ask, at, { outcome: "refused", note })
      ),
    ],
  }
}
