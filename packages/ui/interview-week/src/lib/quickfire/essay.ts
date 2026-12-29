/**
 * Quickfire's essay (QF4, paulgsc/some-ui#4473; C3045): a closed set as a
 * cards essay (`@some-ui/video-render`'s `cards-essay.ts`), the video home
 * renders with the owner's own takes. One essay a set, so one a language and
 * week (C3046).
 *
 * For each card, one chapter:
 *
 * 1. **The question**, its code and its choices, on a quiz card that says
 *    nothing of the answer, so whoever watches can pick too.
 * 2. **Why, in the owner's voice:** a spoken card that plays their take
 *    whole. Left out when there is none home could hear.
 * 3. **The answer:** the same quiz card answered. What is right and why, why
 *    each other choice isn't, and what settled it.
 *
 * The answer is told here and nowhere else, so only a set home lists as
 * `closed` makes an essay. A card with no pick, or no reason said, is taught
 * the same, and nothing says it was left (C2553); no essay keeps a score.
 *
 * Code writes the cut list: the order, the cards, who picked what, the
 * proof's line and every joining word. The model writes only what is said of
 * each card (`QuickfireWordsSchema`), since a key's text is written to be
 * read, and a symbol has to be said as words.
 *
 * It reads the key, so nothing the package exports may import it
 * (`__tests__/apart.test.ts`). The routine's tools call it: `essayOwed`
 * before the model writes, `quickfireEssay` after.
 */
import { heardByNote } from "@interview-week/lib/essay/record"
import type { Heard } from "@interview-week/lib/essay/record"
import { issueLines } from "@interview-week/lib/issues"
import type { MailboxFile } from "@interview-week/lib/monday/bundle"
import { EMPLOYERS, employersIn } from "@interview-week/lib/monday/employers"
import type { readKey } from "@interview-week/lib/quickfire/key"
import {
  CardIdSchema,
  ChoiceIdSchema,
  SUBJECT_NAMES,
} from "@interview-week/lib/quickfire/set"
import type {
  QuickfireCard,
  QuickfireSet,
  Topic,
} from "@interview-week/lib/quickfire/set"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import { assertNever } from "@some-ui/core-utils"
import {
  CARDS_MOST_MS,
  CUT_LIST_SCHEMA,
  parseCardsEssay,
} from "@some-ui/video-render"
import type { CutList } from "@some-ui/video-render"
import { z } from "zod"

type QuickfireKey = Extract<ReturnType<typeof readKey>, { ok: true }>["key"]
type Answer = QuickfireKey["answers"][number]
type Proof = Extract<Answer, { kind: "knowledge" }>["proof"][number]

/** The series a quickfire essay is drawn in: the first version with the quiz card. */
const SERIES = { id: "cheat-sheet", version: 8 } as const

const TOPIC_NAMES: Record<Topic, string> = {
  ...SUBJECT_NAMES,
  decisions: "Decisions",
}

const Instant = z.iso.datetime({ offset: true })

/** A set's record as home lists it in the routine's index; keys home adds later are dropped. */
const SetRecordSchema = z.object({
  set: z.string(),
  opens: Instant,
  due: Instant,
  closed: z.boolean(),
  cards: z.array(
    z.object({
      card: CardIdSchema,
      pick: z.object({ choice: ChoiceIdSchema }).nullable(),
      takes: z.array(
        z.object({ take: z.string().min(1), recordedAt: Instant })
      ),
    })
  ),
})
export type SetRecord = z.infer<typeof SetRecordSchema>

/** The sets home's quickfire index (`index-quickfire-<stamp>.json`) lists; anything else lists none. */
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

/** What became of the owner's reason for a card. */
type Reason =
  /** Its newest take home could hear, and what it heard. */
  | {
      readonly kind: "take"
      readonly take: string
      readonly transcript: string
    }
  /** Something was said, and home couldn't make it out. */
  | { readonly kind: "unheard" }
  | { readonly kind: "none" }

/** One card as the model reads it to write its words: everything code knows of it. */
type CardOwed = {
  readonly card: QuickfireCard
  readonly answer: Answer
  readonly pick: string | null
  readonly reason: Reason
}

/** An essay a closed set is owed, before the model writes a word. */
export type EssayOwed = {
  readonly set: string
  readonly topic: Topic
  readonly cards: ReadonlyArray<CardOwed>
  /** About how many words each card's fields may take together, so the essay stays within its length. */
  readonly wordsPerCard: number
}

/** Said at a calm pace, as `readingMs` counts (`@some-ui/video-render`). */
const WORD_MS = 400
/** Kept for the opening, the close and each scene's pauses. */
const AROUND_MS = 60_000
const CARD_PAUSES_MS = 3_600
/** Code's own words on a card: "Chapter 3.", "The answer is B:", "Why not A," and the like. */
const JOINING_WORDS = 16

const wordsPerCard = (cards: number): number =>
  Math.floor(((CARDS_MOST_MS - AROUND_MS) / cards - CARD_PAUSES_MS) / WORD_MS) -
  JOINING_WORDS

/** The owner's reason among `takes`: the newest home heard, or that there was one it couldn't make out. */
function reasonOf(
  takes: SetRecord["cards"][number]["takes"],
  heard: ReadonlyMap<string, Heard>
): Reason {
  const newestFirst = [...takes].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
  )
  for (const { take } of newestFirst) {
    const got = heard.get(take)
    if (got?.hearing === "heard" && got.text.trim() !== "")
      return { kind: "take", take, transcript: got.text.trim() }
  }
  return newestFirst.some(({ take }) => heard.get(take)?.hearing === "unheard")
    ? { kind: "unheard" }
    : { kind: "none" }
}

export type Owed =
  | { readonly ok: true; readonly essay: EssayOwed }
  /** Why it can't be written yet, and the takes the mailbox has no words for. */
  | {
      readonly ok: false
      readonly why: string
      readonly takes: ReadonlyArray<string>
    }

/**
 * The essay `set` is owed, from its key, home's `record` of it and the
 * mailbox's transcripts; or why it has to wait: its week is still open, or
 * home hasn't heard every take of it.
 */
export function essayOwed(input: {
  readonly set: QuickfireSet
  readonly key: QuickfireKey
  readonly record: SetRecord
  readonly transcripts: ReadonlyArray<MailboxFile>
}): Owed {
  const { set, key, record } = input
  const waits = (why: string, takes: ReadonlyArray<string> = []): Owed => ({
    ok: false,
    why,
    takes,
  })
  if (record.set !== set.id || key.set !== set.id)
    return waits(`its record is ${record.set}'s and its key ${key.set}'s`)
  if (!record.closed)
    return waits("its week is still open, and the essay tells the answers")
  const heard = heardByNote(input.transcripts)
  const unread = record.cards.flatMap(({ takes }) =>
    takes.flatMap(({ take }) => (heard.has(take) ? [] : [take]))
  )
  if (unread.length > 0)
    return waits("home hasn't sent the words of every take", unread)
  const cards: Array<CardOwed> = []
  for (const [i, card] of set.cards.entries()) {
    const answer = key.answers[i]
    if (answer?.card !== card.id)
      return waits(`its key has no answer for ${card.id}`)
    const held = record.cards.find((c) => c.card === card.id)
    const pick = held?.pick?.choice ?? null
    if (pick !== null && !card.choices.some(({ id }) => id === pick))
      return waits(`the pick of ${card.id} is ${pick}, which it doesn't have`)
    cards.push({
      card,
      answer,
      pick,
      reason: reasonOf(held?.takes ?? [], heard),
    })
  }
  return {
    ok: true,
    essay: {
      set: set.id,
      topic: set.topic,
      cards,
      wordsPerCard: wordsPerCard(cards.length),
    },
  }
}

const Said = z.string().trim().min(1)

/** What the model writes for an essay: words to be said, symbols as words. */
const QuickfireWordsSchema = z.strictObject({
  set: z.string(),
  /** What the set is about and what a listener can tell apart by the end, in a sentence or two. */
  opening: Said,
  cards: z.array(
    z.strictObject({
      card: CardIdSchema,
      /** The question, said. */
      ask: Said,
      choices: z.array(
        z.strictObject({
          id: ChoiceIdSchema,
          /** The choice, said. */
          said: Said,
          /** Why it is right or wrong, said. */
          why: Said,
          /** The same in a few words, shown under it. */
          note: Said.max(QUIZ_MOST.note),
        })
      ),
      /** What settled it, said. */
      proof: Said,
      /** What to say back to the owner's reason: only for a card with one home heard. */
      reply: Said.optional(),
    })
  ),
  /** What to come back to, said last. */
  close: Said,
})
export type QuickfireWords = z.infer<typeof QuickfireWordsSchema>

/** `detail` after `head` where the card has room for both, else `head` alone. */
const within = (head: string, detail: string): string => {
  const whole = `${head}${detail.replace(/\s+/g, " ")}`
  return whole.length <= QUIZ_MOST.proof ? whole : head
}

/**
 * What settled a card, as its foot shows it. The one reader of a run's
 * result here, so QF5 (#4474) moves it to `@some-ui/program-proof`'s in one
 * place.
 */
function proofLine(proof: Proof): string {
  if (proof.kind === "docs")
    return within(
      `From ${new URL(proof.url).host}`,
      `, version ${proof.version}`
    )
  const { result } = proof
  const ran = `Run with ${proof.tool} ${proof.version}`
  switch (result.outcome) {
    case "compile-error": {
      return within(
        `${ran}: refused`,
        result.code === null ? "" : `, ${result.code}`
      )
    }
    case "accepted": {
      return `${ran}: accepted`
    }
    case "prints": {
      return within(ran, `: ${result.stdout.trim().split("\n").join(", ")}`)
    }
    case "panics":
    case "throws": {
      return `${ran}: it ${result.outcome}`
    }
    default: {
      return assertNever(result)
    }
  }
}

const proofOf = (answer: Answer): string => {
  if (answer.kind === "decision")
    return `From the recorded call ${answer.proof.call}`
  const [first, ...rest] = answer.proof.map(proofLine)
  return rest.reduce((line, next) => within(line, ` · ${next}`), first ?? "")
}

/** `text` ending as a sentence does. */
const sentence = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`

/** Words that keep a score, which the essay never does. */
const SCORES =
  /\b(?:scor(?:e|es|ed|ing)|graded?|out of (?:\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|got (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|none|all) (?:right|wrong))\b/i

/** Words that remark on a card left alone, which the essay never does (C2553). */
const REMARKS =
  /\b(?:unanswered|you (?:skipped|left (?:it|this|that) (?:blank|alone|open)|(?:didn['’]t|did not|never) (?:pick|choose|chose|answer|answered)))\b/i

/** Every string the model wrote, by where it is. */
function written(words: QuickfireWords): Array<[string, string]> {
  const out: Array<[string, string]> = [
    ["opening", words.opening],
    ["close", words.close],
  ]
  for (const c of words.cards) {
    const at = `cards["${c.card}"]`
    out.push([`${at}.ask`, c.ask], [`${at}.proof`, c.proof])
    if (c.reply !== undefined) out.push([`${at}.reply`, c.reply])
    for (const choice of c.choices) {
      const of = `${at}.choices["${choice.id}"]`
      out.push(
        [`${of}.said`, choice.said],
        [`${of}.why`, choice.why],
        [`${of}.note`, choice.note]
      )
    }
  }
  return out
}

/** Every reason the words don't fit what is owed. */
function wordsProblems(
  owed: EssayOwed,
  words: QuickfireWords,
  employers: ReadonlyArray<string>
): Array<string> {
  const problems: Array<string> = []
  if (words.set !== owed.set)
    problems.push(
      `set: it is "${words.set}", and the essay owed is ${owed.set}'s`
    )
  if (
    words.cards.map(({ card }) => card).join() !==
    owed.cards.map(({ card }) => card.id).join()
  )
    problems.push(
      `cards: write each card once, in order: ${owed.cards.map(({ card }) => card.id).join(", ")}`
    )
  for (const { card, reason } of owed.cards) {
    const at = `cards["${card.id}"]`
    const wrote = words.cards.find((c) => c.card === card.id)
    if (wrote === undefined) continue
    if (
      wrote.choices.map(({ id }) => id).join() !==
      card.choices.map(({ id }) => id).join()
    )
      problems.push(
        `${at}.choices: write each choice once, in order: ${card.choices.map(({ id }) => id).join(", ")}`
      )
    if (reason.kind !== "take" && wrote.reply !== undefined)
      problems.push(`${at}.reply: there is no reason to reply to; leave it out`)
    if (reason.kind === "take" && wrote.reply === undefined)
      problems.push(`${at}.reply: a reason was said; reply to it`)
  }
  for (const [where, text] of written(words)) {
    for (const name of employersIn(text, employers))
      problems.push(`${where}: names ${name}, a company; the essay names none`)
    if (SCORES.test(text))
      problems.push(`${where}: keeps a score; teach the card instead`)
    if (REMARKS.test(text))
      problems.push(
        `${where}: remarks on a card left alone; teach it as any other`
      )
  }
  return problems
}

type Card = { readonly kind: "quiz" | "flow"; readonly params: object }

/** What the opening and the close show: the shape of every chapter, in fixed words that fit. */
const shapeCard = (title: string): Card => ({
  kind: "flow",
  params: {
    kicker: "QUICKFIRE",
    title,
    steps: [
      { label: "Pick one", note: "Each card asks, and says nothing yet." },
      { label: "Say why", note: "The reason, in the owner's own voice." },
      {
        label: "The answer",
        note: "What is right, why, and why not the rest.",
      },
    ],
  },
})

const shot = (id: string, spoken: object, card?: Card): object => ({
  id,
  picture: { kind: "card" },
  // Its take sets how long it holds.
  durationMs: 10_000,
  ...(card === undefined ? {} : { burnIns: [card] }),
  spoken,
})

/** A card's scenes: asked, the owner's reason when there is one to play, and answered. */
function chapter(
  owed: EssayOwed,
  i: number,
  { card, answer, pick, reason }: CardOwed,
  words: QuickfireWords["cards"][number]
): Array<object> {
  const base = {
    kicker:
      `${TOPIC_NAMES[owed.topic]} · card ${i + 1} of ${owed.cards.length}`.toUpperCase(),
    title: card.question,
    ...(card.code === undefined ? {} : { code: card.code.text }),
  }
  const say = (
    id: string
  ): QuickfireWords["cards"][number]["choices"][number] => {
    const found = words.choices.find((c) => c.id === id)
    if (found === undefined) throw new Error(`${card.id}: no words for ${id}`)
    return found
  }
  const right = say(answer.right)
  // The one picked first, since that is the one to clear up.
  const others = words.choices
    .filter(({ id }) => id !== answer.right)
    .sort((a, b) => Number(b.id === pick) - Number(a.id === pick))
  const spoken = reason.kind === "take"
  const told = [
    ...(pick !== null && !spoken ? [`You picked ${pick}.`] : []),
    ...(reason.kind === "unheard"
      ? ["You said why, and the recording couldn't be made out."]
      : []),
    `The answer is ${right.id}: ${sentence(right.said)}`,
    sentence(right.why),
    ...(words.reply === undefined ? [] : [sentence(words.reply)]),
    ...others.map(
      ({ id, said, why }) =>
        `Why not ${id}, ${said.replace(/[.!?]+$/, "")}? ${sentence(why)}`
    ),
    `How that's known: ${sentence(words.proof)}`,
  ]
  return [
    shot(
      card.id,
      {
        role: "scene",
        chapter: `Chapter ${i + 1}. ${words.ask}`,
        narration: words.choices
          .map(({ id, said }) => `${id}: ${sentence(said)}`)
          .join(" "),
      },
      { kind: "quiz", params: { ...base, choices: card.choices } }
    ),
    ...(reason.kind === "take"
      ? [
          shot(`${card.id}-why`, {
            role: "spoken",
            category: "questions",
            exchanges: [
              {
                ask: {
                  voice: "kokoro",
                  said:
                    pick === null
                      ? "What do you say?"
                      : `You picked ${pick}. Why?`,
                },
                answer: { voice: "owner", take: reason.take },
              },
            ],
          }),
        ]
      : []),
    shot(
      `${card.id}-answer`,
      { role: "scene", narration: told.join(" ") },
      {
        kind: "quiz",
        params: {
          ...base,
          choices: card.choices.map((choice) => ({
            ...choice,
            note: say(choice.id).note,
          })),
          right: answer.right,
          ...(pick === null ? {} : { picked: pick }),
          proof: proofOf(answer),
        },
      }
    ),
  ]
}

const FILE = new RegExp(
  `^cards-essay-quickfire-(\\d{4}-w\\d{2}-[a-z]+)-\\d{4}-\\d{2}-\\d{2}\\.json$`
)

/** The set the essay file `name` in the mailbox's `brief` folder is of; null for any other file. */
export const essaySetOf = (name: string): string | null =>
  FILE.exec(name)?.[1] ?? null

export type QuickfireEssay =
  | { readonly ok: true; readonly name: string; readonly body: CutList }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

/**
 * The essay of what is `owed`, from the model's `words`: the file to put in
 * the mailbox's `brief` folder, or every problem. `commit` is the some-ui
 * commit the routine ran at, which every card is stamped with, and `date` the
 * day it is written.
 */
export function quickfireEssay(input: {
  readonly owed: EssayOwed
  readonly words: unknown
  readonly commit: string
  readonly date: string
  /** The owner's own employers (`resumeEmployers`), added to the closed list. */
  readonly resumeEmployers: ReadonlyArray<string>
}): QuickfireEssay {
  const { owed, commit, date } = input
  const parsed = QuickfireWordsSchema.safeParse(input.words)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the words") }
  const words = parsed.data
  const problems = wordsProblems(owed, words, [
    ...EMPLOYERS,
    ...input.resumeEmployers,
  ])
  if (problems.length > 0) return { ok: false, problems }
  const topic = TOPIC_NAMES[owed.topic]
  const week = /^(\d{4})-w0?(\d+)/.exec(owed.set)
  const when = `week ${week?.[2] ?? ""} of ${week?.[1] ?? ""}`
  const key = `quickfire-${owed.set}-${date}`
  const chapters = owed.cards.flatMap((card, i) => {
    const wrote = words.cards[i]
    return wrote === undefined ? [] : chapter(owed, i, card, wrote)
  })
  const about =
    owed.topic === "decisions"
      ? "decisions made here, and why"
      : "short facts that are easy to know and easy to forget"
  const shots = [
    shot(
      "intro",
      {
        role: "intro",
        said: `This is Quickfire, ${topic}, ${when}: ${about}. ${sentence(words.opening)} Each one is asked, then answered, with why. Pick one before the answer comes.`,
      },
      shapeCard(`${topic}, ${when}`)
    ),
    ...chapters,
    shot(
      "close",
      { role: "close", said: sentence(words.close) },
      shapeCard("What to come back to")
    ),
  ]
  const essay = parseCardsEssay(key, {
    schema: CUT_LIST_SCHEMA,
    title: `Quickfire: ${topic}, ${when}`,
    series: SERIES,
    look: "plain",
    voice: "read",
    stamp: { sources: [`paulgsc/some-ui@${commit}`], date },
    shots,
  })
  return essay.ok
    ? { ok: true, name: `cards-essay-${key}.json`, body: essay.value }
    : { ok: false, problems: essay.problems }
}
