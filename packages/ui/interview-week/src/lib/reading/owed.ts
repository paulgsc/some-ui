/**
 * What the Quickfire routine owes an answer (paulgsc/some-ui#4697), chosen by
 * code from the mailbox's transcripts: each reflection the owner said that has
 * no answer there yet, the oldest first. One home could make nothing out of is
 * answered by code once `UNHEARD_DAYS` have passed, in which it may be heard
 * again: an answer is never corrected.
 *
 * A reason said for a card may ask for a reading too. Those home heard in the
 * last `REASONS_DAYS` days with no answer are given beside the reflections,
 * and owe one only when they ask.
 */
import { heardByNote } from "@interview-week/lib/essay/record"
import type { MailboxFile } from "@interview-week/lib/monday/bundle"
import type { ReadingAnswer } from "@interview-week/lib/reading/page"
import { READING_SCHEMA } from "@interview-week/lib/reading/page"
import { z } from "zod"

const BUNDLE_SCHEMA = "some-ui.reading-bundle/1"

/** The first week whose notes are answered: 2026-w53 ends as it began. */
const FIRST_WEEK = "2027-w01"

/** Readings written in one run; a reflection past them waits for the next. Policy (C771). */
export const READINGS_A_NIGHT = 3

/** Long enough that a few missed runs lose no ask. */
const REASONS_DAYS = 7
/** How long a reflection home couldn't make out waits to be heard again. */
const UNHEARD_DAYS = 2
const DAY_MS = 86_400_000

const ANSWER_FILE = /^reading-(.+)\.json$/
export const answerFileName = (note: string): string => `reading-${note}.json`

/** The notes the mailbox's `brief` holds an answer to. */
export const answeredIn = (names: ReadonlyArray<string>): ReadonlySet<string> =>
  new Set(names.flatMap((name) => ANSWER_FILE.exec(name)?.[1] ?? []))

const SaidSchema = z.object({
  note: z.string(),
  of: z.literal("quickfire"),
  ref: z.string(),
  at: z.iso.datetime({ offset: true }),
  heardAt: z.iso.datetime({ offset: true }),
})

/** A set's cards as asked: a set never says which choice is right. */
const CardsSchema = z.object({
  id: z.string(),
  cards: z.array(
    z.object({
      id: z.string(),
      question: z.string(),
      code: z.object({ text: z.string() }).optional(),
      choices: z.array(z.object({ id: z.string(), text: z.string() })),
    })
  ),
})
type Card = z.infer<typeof CardsSchema>["cards"][number]

/** One thing said, and what home heard. */
export type Said = {
  readonly note: string
  readonly ref: string
  readonly at: string
  readonly heard: string
  /** The set's cards, which it may speak of; none when the mailbox lacks the set. */
  readonly cards: ReadonlyArray<Card>
}

export type ReadingBundle = {
  readonly schema: typeof BUNDLE_SCHEMA
  readonly now: string
  /** Each owes an answer. */
  readonly reflections: ReadonlyArray<Said>
  /** Each owes one only when a reading is asked for in it. */
  readonly reasons: ReadonlyArray<Said>
  /** Answers code gives, with no model. */
  readonly unheard: ReadonlyArray<ReadingAnswer>
}

export const isReflection = (ref: string): boolean =>
  ref.endsWith(":reflection")

export function prepareReadings(input: {
  readonly now: Date
  readonly transcripts: ReadonlyArray<MailboxFile>
  readonly sets: ReadonlyArray<MailboxFile>
  readonly answered: ReadonlySet<string>
}): ReadingBundle {
  const { now, transcripts, answered } = input
  const heard = heardByNote(transcripts)
  const cards = new Map(
    input.sets.flatMap(({ body }) => {
      const read = CardsSchema.safeParse(body)
      return read.success ? [[read.data.id, read.data.cards] as const] : []
    })
  )
  const said = new Map<string, z.infer<typeof SaidSchema>>()
  for (const { body } of transcripts) {
    const read = SaidSchema.safeParse(body)
    if (!read.success) continue
    const { note, ref } = read.data
    if (ref.slice(0, FIRST_WEEK.length) >= FIRST_WEEK && !answered.has(note)) {
      // Its latest hearing, whichever file comes last.
      const before = said.get(note)?.heardAt
      if (
        before === undefined ||
        Date.parse(before) < Date.parse(read.data.heardAt)
      )
        said.set(note, read.data)
    }
  }
  const reflections: Array<Said> = []
  const reasons: Array<Said> = []
  const unheard: Array<ReadingAnswer> = []
  const oldestFirst = [...said.values()].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at)
  )
  for (const { note, ref, at, heardAt } of oldestFirst) {
    const days = (now.getTime() - Date.parse(heardAt)) / DAY_MS
    const got = heard.get(note)
    const words = got?.hearing === "heard" ? got.text.trim() : ""
    if (words !== "") {
      const one = {
        note,
        ref,
        at,
        heard: words,
        cards: cards.get(ref.slice(0, ref.lastIndexOf(":"))) ?? [],
      }
      if (isReflection(ref)) reflections.push(one)
      else if (days < REASONS_DAYS) reasons.push(one)
    } else if (isReflection(ref) && days >= UNHEARD_DAYS)
      unheard.push({
        schema: READING_SCHEMA,
        note,
        ref,
        at: now.toISOString(),
        outcome: "refused",
        about: "A reflection with no words home could make out",
        why: "Home couldn't make out what you said. Say it again to ask for a reading.",
      })
  }
  return {
    schema: BUNDLE_SCHEMA,
    now: now.toISOString(),
    reflections,
    reasons,
    unheard,
  }
}
