/**
 * Quickfire's set as the phone holds it, `some-ui.quickfire-set/1` (QF1,
 * paulgsc/some-ui#4470, epic #4469; C3025): short facts of a language or a
 * framework that one knows and forgets, each a question with choices. The
 * owner picks one and may say why aloud.
 *
 * **The family** is a question with an answer key, a pick and a spoken
 * reason. Its cases are the card's `kind`:
 *
 * - `knowledge`, a fact (Quickfire): the phone never says whether the pick
 *   was right. The week's essay does.
 * - `decision`, a recorded call (IW13, #3181): a drill tells what main chose
 *   once the reason is said. How that reaches the phone is IW13's to build;
 *   it is never in this file.
 *
 * What this file never holds, by design:
 *
 * - **The key.** Which choice is right, why, its proof, the concept it tests
 *   and a decision's call are in the key's file (`./key`), which no phone
 *   gets. Every object here is strict, so a `right` or a `why` is refused,
 *   and this module and the package's index import nothing of `./key`
 *   (`__tests__/apart.test.ts`).
 * - **A hint.** Choices are lettered in an order code shuffles, and cards are
 *   only numbered (`./key`), since a card's name could say its answer.
 */
import { issueLines } from "@interview-week/lib/issues"
import { TextSchema, WEEK_ID } from "@interview-week/lib/week"
import { weekAround } from "@some-ui/core-utils"
import { z } from "zod"

export const QUICKFIRE_SET_SCHEMA = "some-ui.quickfire-set/1"

/** The languages and frameworks asked about; `./key`'s `PROOFS` says how each one's keys are proved. */
export const SUBJECTS = ["rust", "typescript", "react", "nextjs"] as const
export type Subject = (typeof SUBJECTS)[number]

export const SUBJECT_NAMES: Record<Subject, string> = {
  rust: "Rust",
  typescript: "TypeScript",
  react: "React",
  nextjs: "Next.js",
}

/** The id of the card at `index`, from 0. */
export const cardIdAt = (index: number): string => `q${index + 1}`

/** What one set is about: a subject, or the owner's recorded decisions. */
export const TOPICS = [...SUBJECTS, "decisions"] as const
export type Topic = (typeof TOPICS)[number]

/**
 * How commonly a fact is met, never how long its card is (C3026): in most days' code, in some
 * weeks', or seldom, so it is the first to go.
 */
export const LEVELS = ["everyday", "sometimes", "seldom"] as const
export type Level = (typeof LEVELS)[number]

/** A card's number in its set, `q1` on: a name could hint at the answer. */
export const CardIdSchema = z
  .string()
  .regex(/^q[1-9]\d*$/, "a card's id is its number in the set, like q1")

/** A choice's letter, `A` to `F`, in the order shown. */
export const ChoiceIdSchema = z
  .string()
  .regex(/^[A-F]$/, "a choice's id is a capital, A to F")

export const CHOICES = { min: 2, max: 6 } as const
export const CARDS = { min: 1, max: 12 } as const

/** The few lines a card shows; `language` is what the code card reads them as. */
export const CodeSchema = z.strictObject({
  language: z.enum(["rust", "typescript"]),
  text: TextSchema.refine(
    (text) => !/\r|\n$/.test(text),
    "code's lines are joined by \\n alone, with none after the last"
  ),
})

const cardFields = {
  id: CardIdSchema,
  question: TextSchema,
  code: CodeSchema.optional(),
  choices: z
    .array(z.strictObject({ id: ChoiceIdSchema, text: TextSchema }))
    .min(CHOICES.min)
    .max(CHOICES.max),
}

const CardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("knowledge"),
    ...cardFields,
    subject: z.enum(SUBJECTS),
    level: z.enum(LEVELS),
  }),
  z.strictObject({ kind: z.literal("decision"), ...cardFields }),
])
export type QuickfireCard = z.infer<typeof CardSchema>

const SetSchema = z.strictObject({
  schema: z.literal(QUICKFIRE_SET_SCHEMA),
  /** `<week>-<topic>`, then its round past the first: `2027-w02-typescript-2` (`setIdOf`). One per id, never reused. */
  id: z.string(),
  topic: z.enum(TOPICS),
  /** Which routine wrote it. */
  by: TextSchema,
  /** Monday 00:00 and Sunday 23:59 of its week, the owner's time, whichever round it is. */
  opens: z.iso
    .datetime({ offset: true })
    .regex(/^20/, "a set opens in this century"),
  due: z.iso.datetime({ offset: true }),
  cards: z.array(CardSchema).min(CARDS.min).max(CARDS.max),
})
export type QuickfireSet = z.infer<typeof SetSchema>

/**
 * One pick on a `knowledge` card, as home keeps it: appended, never written
 * over, so the last one stands. A decision's pick may also be the owner's own
 * (`DecisionPick`, C693), so a drill's record is IW13's to define (#3181).
 */
export const QuickfirePickSchema = z.strictObject({
  set: z.string(),
  card: CardIdSchema,
  choice: ChoiceIdSchema,
  at: z.iso.datetime({ offset: true }),
})
export type QuickfirePick = z.infer<typeof QuickfirePickSchema>

/** The most rounds of a topic a week has: one a day. */
export const ROUNDS_MOST = 7

/**
 * The set of `topic` in `week`: its first, or the `round` that follows once
 * the one before is answered (#4696, C3146). The first carries no number, as
 * every set from before rounds.
 */
export const setIdOf = (week: string, topic: Topic, round = 1): string =>
  round === 1 ? `${week}-${topic}` : `${week}-${topic}-${round}`

/** Which round of its topic's week a set is, from 1. */
export const roundOf = ({ id }: Pick<QuickfireSet, "id">): number =>
  Number(/-([2-7])$/.exec(id)?.[1] ?? 1)

/** What a spoken reason names: its set and its card. */
export const reasonRef = (set: string, card: string): string => `${set}:${card}`

/** The topic a card belongs to. */
const topicOf = (card: QuickfireCard): Topic =>
  card.kind === "decision" ? "decisions" : card.subject

export type SetReading =
  | { ok: true; set: QuickfireSet }
  | { ok: false; problems: Array<string> }

/** A question's or choice's text as a screen shows it, which folds its spaces; code keeps its own. */
const folded = (text: string): string => text.trim().replace(/\s+/g, " ")

const hasRepeat = (texts: ReadonlyArray<string>): boolean =>
  new Set(texts).size < texts.length

/** What `card` asks: its question, its code as written and its choices in any order. */
const askOf = (card: QuickfireCard): string =>
  JSON.stringify([
    folded(card.question),
    card.code?.text ?? null,
    card.choices.map(({ text }) => folded(text)).sort(),
  ])

function relations(set: QuickfireSet): Array<string> {
  const problems: Array<string> = []
  const around = weekAround(new Date(set.opens))
  if (
    !WEEK_ID.test(around.id) ||
    set.id !== setIdOf(around.id, set.topic, roundOf(set))
  ) {
    problems.push(
      `the ${set.topic} set that opens ${around.monday} is ${setIdOf(around.id, set.topic)}, with -2 to -${ROUNDS_MOST} for a later round`
    )
  }
  if (set.opens !== around.opens || set.due !== around.due) {
    problems.push(
      `a set opens Monday 00:00 and is due Sunday 23:59, the owner's time: ${around.opens} and ${around.due}`
    )
  }
  if (set.cards.some(({ id }, i) => id !== cardIdAt(i))) {
    problems.push("its cards are numbered from q1, in order")
  }
  if (hasRepeat(set.cards.map(askOf))) {
    problems.push("two of its cards ask the same")
  }
  for (const card of set.cards) {
    if (topicOf(card) !== set.topic) {
      problems.push(`card "${card.id}": it isn't about ${set.topic}`)
    }
    if (card.choices.some(({ id }, i) => id !== "ABCDEF"[i])) {
      problems.push(`card "${card.id}": its choices are lettered from A`)
    }
    if (hasRepeat(card.choices.map(({ text }) => folded(text)))) {
      problems.push(`card "${card.id}": two of its choices say the same`)
    }
  }
  return problems
}

/** The one door a set comes in by: its schema, then what relates its fields. */
export function readSet(body: unknown): SetReading {
  const parsed = SetSchema.safeParse(body)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the set") }
  const problems = relations(parsed.data)
  return problems.length === 0
    ? { ok: true, set: parsed.data }
    : { ok: false, problems }
}
