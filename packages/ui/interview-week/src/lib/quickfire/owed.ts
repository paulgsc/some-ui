/**
 * What a closed Quickfire week is owed an essay on, if it is owed one (QF4,
 * paulgsc/some-ui#4473), before the model writes a word: every card of the
 * week with its answer, the owner's pick and what home heard of their reason,
 * the twelve the essay teaches and the ones it only names, or why it has to
 * wait. `./essay` says what the essay is.
 *
 * It reads the keys, so nothing the package exports may import it
 * (`__tests__/apart.test.ts`).
 */
import { heardByNote } from "@interview-week/lib/essay/record"
import type { Heard } from "@interview-week/lib/essay/record"
import type { MailboxFile } from "@interview-week/lib/monday/bundle"
import type { readKey } from "@interview-week/lib/quickfire/key"
import {
  CardIdSchema,
  ChoiceIdSchema,
  roundOf,
  setIdOf,
  SUBJECT_NAMES,
  TOPICS,
} from "@interview-week/lib/quickfire/set"
import type {
  QuickfireCard,
  QuickfireSet,
  Topic,
} from "@interview-week/lib/quickfire/set"
import { z } from "zod"

type QuickfireKey = Extract<ReturnType<typeof readKey>, { ok: true }>["key"]
type Answer = QuickfireKey["answers"][number]

/** Each topic as the essay names it. */
export const TOPIC_NAMES: Record<Topic, string> = {
  ...SUBJECT_NAMES,
  decisions: "Decisions",
}

const Instant = z.iso.datetime({ offset: true })

const PickSchema = z.object({ choice: ChoiceIdSchema, at: Instant })

/** A set's record as home lists it in the routine's index; keys home adds later are dropped. */
const SetRecordSchema = z.object({
  set: z.string(),
  opens: Instant,
  due: Instant,
  closed: z.boolean(),
  cards: z.array(
    z.object({
      card: CardIdSchema,
      /** The pick that stands: the last. */
      pick: PickSchema.nullable(),
      /** Every pick made, the last one with them. */
      picks: z.array(PickSchema),
      takes: z.array(
        z.object({ take: z.string().min(1), recordedAt: Instant })
      ),
    })
  ),
})
export type SetRecord = z.infer<typeof SetRecordSchema>

/** The sets home's quickfire index (`index-quickfire-<stamp>.json`) lists; anything else lists none, and `essayOwed` says a set that isn't listed. */
export function indexSets(body: unknown): Array<SetRecord> {
  const parsed = z
    .object({
      schema: z.literal("some-ui.routine-index/1"),
      routine: z.literal("quickfire"),
      sets: z.array(z.unknown()),
    })
    .safeParse(body)
  if (!parsed.success) return []
  return parsed.data.sets.flatMap((set) => {
    const read = SetRecordSchema.safeParse(set)
    return read.success ? [read.data] : []
  })
}

/** A take home couldn't make out, and whether the pick was made or changed after it. */
type Unheard = { readonly take: string; readonly beforePick: boolean }

/** What became of the owner's reason for a card. */
type Reason =
  | {
      /** Its newest take home could hear. */
      readonly kind: "take"
      readonly take: string
      readonly transcript: string
      /** About how long it runs. */
      readonly ms: number
      /** Whether the pick was made or changed after it was said, so it may speak for another choice. */
      readonly beforePick: boolean
      /**
       * A newer take home couldn't make out, null when there is none: the
       * last word on the pick may be in it, so the essay says there was one.
       */
      readonly later: Unheard | null
    }
  /** Something was said, and home couldn't make any of it out. */
  | ({ readonly kind: "unheard" } & Unheard)
  | { readonly kind: "none" }

/** One card as the model reads it to write its words: everything code knows of it. */
export type CardOwed = {
  readonly card: QuickfireCard
  readonly answer: Answer
  readonly pick: string | null
  readonly reason: Reason
}

export type SetOwed = {
  readonly set: string
  readonly topic: Topic
  /** The cards the essay teaches, in the set's order: at least one. */
  readonly cards: ReadonlyArray<CardOwed>
}

/** A card of the week the essay names and doesn't teach. */
export type Untaught = {
  readonly set: string
  readonly topic: Topic
  readonly card: string
  readonly question: string
  /** Whether the card shows code its question is about. */
  readonly coded: boolean
  /** What it tests, as the key names it. */
  readonly concept: Answer["concept"]
  /** The right choice, as the card shows it. */
  readonly answer: string
  /** It was picked wrong, so the routine asks it again. */
  readonly again: boolean
  /** The owner said why, and the essay doesn't play it. */
  readonly spoken: boolean
}

/** The essay a closed week is owed, before the model writes a word. */
export type EssayOwed = {
  readonly week: string
  /** Its sets with a card taught, in `TOPICS`' order, then by round. */
  readonly sets: ReadonlyArray<SetOwed>
  /** The week's other cards, in order. */
  readonly untaught: ReadonlyArray<Untaught>
  /** Each card's newest take home couldn't make out, when none after it was heard, for the routine to say: the untaught cards' too. */
  readonly unheard: ReadonlyArray<string>
  /**
   * How many words each card's fields may take together, on average over the
   * week, so the teaching keeps to its length. A choice's `said` counts
   * twice, since it is said with the question and with the answer; its
   * `note` is only shown, and counts for nothing.
   */
  readonly wordsPerCard: number
}

/**
 * The most cards an essay teaches, over every language (C3048): what
 * `TEACHING_MOST_MS` holds at about a minute each. A week may ask more.
 */
export const TAUGHT_MOST = 12

/** The teaching's share of `QUICKFIRE_MOST_MS`; the owner's takes have the rest. */
export const TEACHING_MOST_MS = 840_000
/** Said at a calm pace, as `readingMs` counts (`@some-ui/video-render`). */
const WORD_MS = 400
/** Kept for the opening, the close and each chapter's line. */
const AROUND_MS = 80_000
/** The pauses of a card's two scenes, asked and answered. */
const CARD_PAUSES_MS = 2_400
/** What a spoken card adds to its take: Kokoro's question, and the pauses. */
export const TAKE_AROUND_MS = 6_000
/** What a take runs on past its last word, as recordings do. */
const TRAIL_MS = 2_000
/** Saying that a take was left out. */
export const LEFT_OUT_MS = 10_000
/** The most words a card is given however short the week, so each line is one the speaker takes. */
const CARD_WORDS_MOST = 400

/** Code's own words on a card of `choices`: "Card 3.", each letter, "The answer is B:", "Why not A,", "You picked D." and the like. */
const joiningWords = (choices: number): number => 20 + 4 * choices

const wordsPerCard = (cards: ReadonlyArray<QuickfireCard>): number => {
  const words =
    (TEACHING_MOST_MS - AROUND_MS - cards.length * CARD_PAUSES_MS) / WORD_MS
  const joining = cards.reduce(
    (sum, { choices }) => sum + joiningWords(choices.length),
    0
  )
  return Math.min(CARD_WORDS_MOST, Math.floor((words - joining) / cards.length))
}

/** When the standing pick was settled on: tapping the same choice again doesn't move it. */
function settledAt(
  pick: SetRecord["cards"][number]["pick"],
  picks: SetRecord["cards"][number]["picks"]
): number | null {
  if (pick === null) return null
  let at = Date.parse(pick.at)
  const newestFirst = [...picks].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at)
  )
  for (const { choice, at: when } of newestFirst) {
    if (choice !== pick.choice) break
    at = Math.min(at, Date.parse(when))
  }
  return at
}

/** The owner's reason in `held`: the newest take home heard, or that there was one it couldn't make out. */
function reasonOf(
  { takes, pick, picks }: SetRecord["cards"][number],
  heard: ReadonlyMap<string, Heard>
): Reason {
  const newestFirst = [...takes].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
  )
  const settled = settledAt(pick, picks)
  const beforePick = (recordedAt: string): boolean =>
    settled !== null && settled > Date.parse(recordedAt)
  let later: Unheard | null = null
  for (const { take, recordedAt } of newestFirst) {
    const got = heard.get(take)
    if (got?.hearing === "unheard")
      later ??= { take, beforePick: beforePick(recordedAt) }
    if (got?.hearing !== "heard" || got.text.trim() === "") continue
    const transcript = got.text.trim()
    const saidMs =
      got.words?.at(-1)?.endMs ?? transcript.split(/\s+/).length * WORD_MS
    return {
      kind: "take",
      take,
      transcript,
      ms: saidMs + TRAIL_MS,
      beforePick: beforePick(recordedAt),
      later,
    }
  }
  return later === null ? { kind: "none" } : { kind: "unheard", ...later }
}

/** One set of a week: what the phone was given, its key, and home's record of it. */
export type SetHeld = {
  readonly set: QuickfireSet
  readonly key: QuickfireKey
  /** Null when home's index doesn't list it, or lists it in a shape this can't read. */
  readonly record: SetRecord | null
}

type Waits = {
  readonly ok: false
  /** Why it can't be written yet, and the takes the mailbox has no words for. */
  readonly why: string
  readonly takes: ReadonlyArray<string>
}
export type Owed =
  /** The essay; null when the week owes none, since nothing was picked or said in it. */
  { readonly ok: true; readonly essay: EssayOwed | null } | Waits

const waits = (why: string, takes: ReadonlyArray<string> = []): Waits => ({
  ok: false,
  why,
  takes,
})

/** A set as the essay teaches it, or why it can't yet. */
function setOwed(
  week: string,
  { set, key, record }: SetHeld,
  heard: ReadonlyMap<string, Heard>
): SetOwed | string {
  if (set.id !== setIdOf(week, set.topic, roundOf(set)))
    return `${set.id} isn't ${week}'s`
  if (record === null)
    return `${set.id}: home's index doesn't list it, so its week may still be open, or lists it in a shape this can't read`
  if (record.set !== set.id || key.set !== set.id)
    return `${set.id}: its record is ${record.set}'s and its key ${key.set}'s`
  if (!record.closed)
    return `${set.id}: its week is still open, and the essay tells the answers`
  const cards: Array<CardOwed> = []
  for (const [i, card] of set.cards.entries()) {
    const answer = key.answers[i]
    const held = record.cards.find((c) => c.card === card.id)
    if (answer?.card !== card.id)
      return `${set.id}: its key has no answer for ${card.id}`
    if (held === undefined) return `${set.id}: its record has no ${card.id}`
    const pick = held.pick?.choice ?? null
    if (pick !== null && !card.choices.some(({ id }) => id === pick))
      return `${set.id}: the pick of ${card.id} is ${pick}, which it doesn't have`
    cards.push({ card, answer, pick, reason: reasonOf(held, heard) })
  }
  return { set: set.id, topic: set.topic, cards }
}

export const pickedWrong = ({ pick, answer }: CardOwed): boolean =>
  pick !== null && pick !== answer.right

/**
 * How soon a card is taught when there are too many (C3049): picked wrong; a
 * reason said that home could hear, which the essay can play; no pick, whose
 * fact a later week may ask again; picked right with no reason to play.
 */
const rankOf = (card: CardOwed): number =>
  pickedWrong(card)
    ? 0
    : card.reason.kind === "take"
      ? 1
      : card.pick === null
        ? 2
        : 3

/** Which round of its topic's week `set` is. */
export const roundOfOwed = ({ set }: Pick<SetOwed, "set">): number =>
  roundOf({ id: set })

/** The cards an essay of `sets` teaches, at most `TAUGHT_MOST`: each topic's first by `rankOf`, then the rest by it, ties in the order they were asked: by round, then topic. */
function taughtOf(sets: ReadonlyArray<SetOwed>): ReadonlySet<CardOwed> {
  // `sort` is stable, so ties keep their set's and card's order.
  const byRank = (cards: ReadonlyArray<CardOwed>): ReadonlyArray<CardOwed> =>
    [...cards].sort((a, b) => rankOf(a) - rankOf(b))
  const asked = [...sets].sort((a, b) => roundOfOwed(a) - roundOfOwed(b))
  const cardsOn = (topic?: Topic): ReadonlyArray<CardOwed> =>
    asked.flatMap((set) =>
      topic === undefined || set.topic === topic ? set.cards : []
    )
  const topics = [...new Set(sets.map(({ topic }) => topic))]
  const firsts = topics.flatMap((topic) => byRank(cardsOn(topic)).slice(0, 1))
  const others = byRank(cardsOn().filter((card) => !firsts.includes(card)))
  return new Set([...firsts, ...others].slice(0, TAUGHT_MOST))
}

const untaughtOf = (
  { set, topic, cards }: SetOwed,
  taught: ReadonlySet<CardOwed>
): Array<Untaught> =>
  cards
    .filter((owed) => !taught.has(owed))
    .map((owed) => ({
      set,
      topic,
      card: owed.card.id,
      question: owed.card.question,
      coded: owed.card.code !== undefined,
      concept: owed.answer.concept,
      answer:
        owed.card.choices.find(({ id }) => id === owed.answer.right)?.text ??
        "",
      again: pickedWrong(owed),
      spoken: owed.reason.kind !== "none",
    }))

/**
 * The essay `week` is owed, from every set offered in it (its key and home's
 * record of it) and the mailbox's transcripts; or why it has to wait: the
 * week is still open, or home hasn't heard every take of it. A closed week in
 * which nothing was picked and nothing said owes none (C3072), a take home
 * heard as silence included; a pick or a reason that reaches home later still
 * makes it owed.
 */
export function essayOwed(input: {
  readonly week: string
  readonly sets: ReadonlyArray<SetHeld>
  readonly transcripts: ReadonlyArray<MailboxFile>
}): Owed {
  const { week } = input
  const held = [...input.sets].sort(
    (a, b) =>
      TOPICS.indexOf(a.set.topic) - TOPICS.indexOf(b.set.topic) ||
      roundOf(a.set) - roundOf(b.set)
  )
  if (held.length === 0) return waits(`${week} has no set`)
  if (new Set(held.map(({ set }) => set.id)).size < held.length)
    return waits(`a set of ${week} is given twice`)
  const heard = heardByNote(input.transcripts)
  const sets: Array<SetOwed> = []
  for (const one of held) {
    const owed = setOwed(week, one, heard)
    if (typeof owed === "string") return waits(owed)
    sets.push(owed)
  }
  const unread = held.flatMap(({ record }) =>
    (record?.cards ?? []).flatMap(({ takes }) =>
      takes.flatMap(({ take }) => (heard.has(take) ? [] : [take]))
    )
  )
  if (unread.length > 0)
    return waits("home hasn't sent the words of every take", unread)
  const isLeft = ({ pick, reason }: CardOwed): boolean =>
    pick === null && reason.kind === "none"
  if (sets.every(({ cards }) => cards.every(isLeft)))
    return { ok: true, essay: null }
  const taught = taughtOf(sets)
  return {
    ok: true,
    essay: {
      week,
      sets: sets.flatMap((set) => {
        const cards = set.cards.filter((card) => taught.has(card))
        return cards.length === 0 ? [] : [{ ...set, cards }]
      }),
      untaught: sets.flatMap((set) => untaughtOf(set, taught)),
      unheard: sets.flatMap(({ cards }) =>
        cards.flatMap(({ reason }) =>
          reason.kind === "unheard"
            ? [reason.take]
            : reason.kind === "take" && reason.later !== null
              ? [reason.later.take]
              : []
        )
      ),
      wordsPerCard: wordsPerCard([...taught].map(({ card }) => card)),
    },
  }
}
