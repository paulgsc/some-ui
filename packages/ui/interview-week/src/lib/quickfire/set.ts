/**
 * Quickfire's set as the phone holds it, `some-ui.quickfire-set/1` (QF1,
 * paulgsc/some-ui#4470, epic #4469; C3025): short facts of a language or a
 * framework that one knows and forgets, each a question with choices. The
 * owner picks one, may say why aloud, and is never told here whether the pick
 * was right; the week's essay tells it.
 *
 * **The family** is a question with an answer key, a pick and a spoken
 * reason. Its cases are the card's `kind`: `knowledge` (a fact, Quickfire)
 * and `decision` (a recorded call, IW13, #3181).
 *
 * What this file never holds, by design:
 *
 * - **The key.** Which choice is right, why, its proof, the concept it tests
 *   and a decision's call are in the key's file (`./key`), which no phone
 *   gets. Every object here is strict, so a `right` or a `why` is refused,
 *   and this module and the package's index import nothing of `./key`
 *   (`__tests__/apart.test.ts`).
 * - **A hint.** Choices are lettered in an order code shuffles (`./key`).
 */
import { SLUG, SLUG_MAX, TextSchema, WEEK_ID } from "@interview-week/lib/week"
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

/** What one set is about: a subject, or the owner's recorded decisions. */
export const TOPICS = [...SUBJECTS, "decisions"] as const
export type Topic = (typeof TOPICS)[number]

/**
 * How commonly a fact is met (the owner, 2026-12-28: facts "you know and
 * forget"), never how long its card is (C3026): in most days' code, in some
 * weeks', or seldom, so it is the first to go.
 */
export const LEVELS = ["everyday", "sometimes", "seldom"] as const
export type Level = (typeof LEVELS)[number]

export const CardIdSchema = z
  .string()
  .max(SLUG_MAX, `an id is at most ${SLUG_MAX} characters`)
  .regex(SLUG, "an id is a kebab slug, like array-copy")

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
  /** `<week>-<topic>`: `2027-w02-typescript`. One per id, never reused. */
  id: z.string(),
  topic: z.enum(TOPICS),
  /** Which routine wrote it. */
  by: TextSchema,
  /** Monday 00:00 and Sunday 23:59, the owner's time. */
  opens: z.iso.datetime({ offset: true }),
  due: z.iso.datetime({ offset: true }),
  cards: z.array(CardSchema).min(CARDS.min).max(CARDS.max),
})
export type QuickfireSet = z.infer<typeof SetSchema>

/** One pick, as home keeps it: appended, never written over, so the last one stands. */
export const QuickfirePickSchema = z.strictObject({
  set: z.string(),
  card: CardIdSchema,
  choice: ChoiceIdSchema,
  at: z.iso.datetime({ offset: true }),
})
export type QuickfirePick = z.infer<typeof QuickfirePickSchema>

/** The set of `topic` in `week`. */
export const setIdOf = (week: string, topic: Topic): string =>
  `${week}-${topic}`

/** What a spoken reason names: its set and its card. */
export const reasonRef = (set: string, card: string): string => `${set}:${card}`

/** The topic a card belongs to. */
const topicOf = (card: QuickfireCard): Topic =>
  card.kind === "decision" ? "decisions" : card.subject

export type SetReading =
  | { ok: true; set: QuickfireSet }
  | { ok: false; problems: Array<string> }

/** The names in `items` used more than once. */
export const repeated = (items: ReadonlyArray<string>): Array<string> => [
  ...new Set(items.filter((item, i) => items.indexOf(item) !== i)),
]

/** Each issue of a schema as a line: where, then what. */
export const issueLines = (error: z.ZodError): Array<string> =>
  error.issues.map(
    ({ path, message }) => `${path.join(".") || "the file"}: ${message}`
  )

function relations(set: QuickfireSet): Array<string> {
  const problems: Array<string> = []
  const around = weekAround(new Date(set.opens))
  if (!WEEK_ID.test(around.id) || set.id !== setIdOf(around.id, set.topic)) {
    problems.push(
      `the ${set.topic} set that opens ${around.monday} is ${setIdOf(around.id, set.topic)}`
    )
  }
  if (set.opens !== around.opens || set.due !== around.due) {
    problems.push(
      `a set opens Monday 00:00 and is due Sunday 23:59, the owner's time: ${around.opens} and ${around.due}`
    )
  }
  for (const id of repeated(set.cards.map((card) => card.id))) {
    problems.push(`card "${id}": its id is used twice`)
  }
  for (const card of set.cards) {
    if (topicOf(card) !== set.topic) {
      problems.push(`card "${card.id}": it isn't about ${set.topic}`)
    }
    if (card.choices.some(({ id }, i) => id !== "ABCDEF"[i])) {
      problems.push(`card "${card.id}": its choices are lettered from A`)
    }
    if (repeated(card.choices.map(({ text }) => text)).length > 0) {
      problems.push(`card "${card.id}": two of its choices say the same`)
    }
  }
  return problems
}

/** The one door a set comes in by: its schema, then what relates its fields. */
export function readSet(body: unknown): SetReading {
  const parsed = SetSchema.safeParse(body)
  if (!parsed.success) return { ok: false, problems: issueLines(parsed.error) }
  const problems = relations(parsed.data)
  return problems.length === 0
    ? { ok: true, set: parsed.data }
    : { ok: false, problems }
}
