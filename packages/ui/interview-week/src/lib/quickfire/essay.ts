/**
 * Quickfire's essay (QF4, paulgsc/some-ui#4473; C3045): a closed week's sets
 * as one cards essay (`@some-ui/video-render`'s `cards-essay.ts`), the video
 * home renders with the owner's own takes. One essay a week, each language a
 * chapter of it, so one can be rewatched alone (C3046).
 *
 * For each card of a language (C3047):
 *
 * 1. **The question**, its code and its choices, on a quiz card that marks
 *    nothing, so whoever watches can pick too.
 * 2. **Why, in the owner's voice:** a spoken card that plays their take
 *    whole. Left out when there is none home could hear.
 * 3. **The answer:** the same quiz card answered. What is right and why, why
 *    each other choice isn't, and what settled it.
 *
 * **When the takes run long** (C3048), the longest is left out, whole, until
 * the week fits its length, one of a card picked wrong last: the teaching never gives way, no take is ever
 * cut, and the essay says each one it leaves out.
 *
 * **When a week has more cards than an essay teaches** (C3048), a fixed
 * order picks them: one of each language, then those picked wrong, then those
 * picked right with a reason said, then the rest. The essay says how many are
 * left, its description names each with its answer, and `untaught` lists
 * them, a wrong one marked to be asked again.
 *
 * The answer is told here and nowhere else, so only a week home lists as
 * `closed` makes an essay. A card with no pick, or no reason said, is taught
 * the same, and nothing says it was left (C2553); no essay keeps a score.
 *
 * Code writes the cut list: the order, the cards, who picked what, the
 * proof's line and every joining word. The model writes only what is said of
 * each card (`QuickfireWordsSchema`), since a key's text is written to be
 * read, and a symbol has to be said as words. What no check here can tell:
 * that its opening or a question gives no answer away, and that it keeps no
 * score and remarks on no card left alone in words `SCORES` and `REMARKS`
 * don't know. Whoever writes or reviews the words reads for those.
 *
 * It reads the keys, so nothing the package exports may import it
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
  setIdOf,
  SUBJECT_NAMES,
  TOPICS,
} from "@interview-week/lib/quickfire/set"
import type {
  QuickfireCard,
  QuickfireSet,
  Topic,
} from "@interview-week/lib/quickfire/set"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import { assertNever } from "@some-ui/core-utils"
import {
  CUT_LIST_SCHEMA,
  DESCRIPTION_MOST_BYTES,
  estimatedCardsMs,
  parseCardsEssay,
  QUICKFIRE_KEY,
  QUICKFIRE_MOST_MS,
} from "@some-ui/video-render"
import type { CutList, Parsed } from "@some-ui/video-render"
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
      pick: z.object({ choice: ChoiceIdSchema, at: Instant }).nullable(),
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
  | {
      /** Its newest take home could hear. */
      readonly kind: "take"
      readonly take: string
      readonly transcript: string
      /** About how long it runs. */
      readonly ms: number
      /** Whether the pick was made or changed after it was said, so it may speak for another choice. */
      readonly beforePick: boolean
    }
  /** Something was said, and home couldn't make any of it out. */
  | { readonly kind: "unheard"; readonly beforePick: boolean }
  | { readonly kind: "none" }

/** One card as the model reads it to write its words: everything code knows of it. */
type CardOwed = {
  readonly card: QuickfireCard
  readonly answer: Answer
  readonly pick: string | null
  readonly reason: Reason
}

type SetOwed = {
  readonly set: string
  readonly topic: Topic
  /** The cards the essay teaches, in the set's order: at least one. */
  readonly cards: ReadonlyArray<CardOwed>
}

/** A card of the week the essay names and doesn't teach. */
type Untaught = {
  readonly set: string
  readonly topic: Topic
  readonly card: string
  readonly question: string
  /** The right choice, as the card shows it. */
  readonly answer: string
  /** It was picked wrong, so the routine asks it again. */
  readonly again: boolean
}

/** The essay a closed week is owed, before the model writes a word. */
export type EssayOwed = {
  readonly week: string
  /** Its sets, in `TOPICS`' order. */
  readonly sets: ReadonlyArray<SetOwed>
  /** The week's other cards, in order. */
  readonly untaught: ReadonlyArray<Untaught>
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
const TEACHING_MOST_MS = 840_000
/** Said at a calm pace, as `readingMs` counts (`@some-ui/video-render`). */
const WORD_MS = 400
/** Kept for the opening, the close and each chapter's line. */
const AROUND_MS = 60_000
/** The pauses of a card's two scenes, asked and answered. */
const CARD_PAUSES_MS = 2_400
/** What a spoken card adds to its take: Kokoro's question, and the pauses. */
const TAKE_AROUND_MS = 6_000
/** What a take runs on past its last word, as recordings do. */
const TRAIL_MS = 2_000
/** Saying that a take was left out. */
const LEFT_OUT_MS = 10_000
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

/** The owner's reason in `held`: the newest take home heard, or that there was one it couldn't make out. */
function reasonOf(
  { takes, pick }: SetRecord["cards"][number],
  heard: ReadonlyMap<string, Heard>
): Reason {
  const newestFirst = [...takes].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
  )
  const beforePick = (recordedAt: string): boolean =>
    pick !== null && Date.parse(pick.at) > Date.parse(recordedAt)
  for (const { take, recordedAt } of newestFirst) {
    const got = heard.get(take)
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
    }
  }
  const garbled = newestFirst.find(
    ({ take }) => heard.get(take)?.hearing === "unheard"
  )
  return garbled === undefined
    ? { kind: "none" }
    : { kind: "unheard", beforePick: beforePick(garbled.recordedAt) }
}

/** One set of a week: what the phone was given, its key, and home's record of it. */
export type SetHeld = {
  readonly set: QuickfireSet
  readonly key: QuickfireKey
  readonly record: SetRecord
}

type Waits = {
  readonly ok: false
  /** Why it can't be written yet, and the takes the mailbox has no words for. */
  readonly why: string
  readonly takes: ReadonlyArray<string>
}
export type Owed = { readonly ok: true; readonly essay: EssayOwed } | Waits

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
  if (set.id !== setIdOf(week, set.topic)) return `${set.id} isn't ${week}'s`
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

const pickedWrong = ({ pick, answer }: CardOwed): boolean =>
  pick !== null && pick !== answer.right

/** How soon a card is taught when there are too many: wrong, right with a reason said, the rest. */
const rankOf = (card: CardOwed): number =>
  pickedWrong(card)
    ? 0
    : card.pick !== null && card.reason.kind === "take"
      ? 1
      : 2

/** The cards an essay of `sets` teaches, at most `TAUGHT_MOST`: each set's first by `rankOf`, then the rest by it, ties in order. */
function taughtOf(sets: ReadonlyArray<SetOwed>): ReadonlySet<CardOwed> {
  // `sort` is stable, so ties keep their set's and card's order.
  const byRank = (cards: ReadonlyArray<CardOwed>): ReadonlyArray<CardOwed> =>
    [...cards].sort((a, b) => rankOf(a) - rankOf(b))
  const firsts = sets.flatMap(({ cards }) => byRank(cards).slice(0, 1))
  const others = byRank(
    sets.flatMap(({ cards }) => cards.filter((card) => !firsts.includes(card)))
  )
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
      answer:
        owed.card.choices.find(({ id }) => id === owed.answer.right)?.text ??
        "",
      again: pickedWrong(owed),
    }))

/**
 * The essay `week` is owed, from every set offered in it (its key and home's
 * record of it) and the mailbox's transcripts; or why it has to wait: the
 * week is still open, or home hasn't heard every take of it.
 */
export function essayOwed(input: {
  readonly week: string
  readonly sets: ReadonlyArray<SetHeld>
  readonly transcripts: ReadonlyArray<MailboxFile>
}): Owed {
  const { week } = input
  const held = [...input.sets].sort(
    (a, b) => TOPICS.indexOf(a.set.topic) - TOPICS.indexOf(b.set.topic)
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
    record.cards.flatMap(({ takes }) =>
      takes.flatMap(({ take }) => (heard.has(take) ? [] : [take]))
    )
  )
  if (unread.length > 0)
    return waits("home hasn't sent the words of every take", unread)
  const taught = taughtOf(sets)
  return {
    ok: true,
    essay: {
      week,
      sets: sets.map((set) => ({
        ...set,
        cards: set.cards.filter((card) => taught.has(card)),
      })),
      untaught: sets.flatMap((set) => untaughtOf(set, taught)),
      wordsPerCard: wordsPerCard([...taught].map(({ card }) => card)),
    },
  }
}

const Said = z.string().trim().min(1)

/** What the model writes of a card: words to be said, symbols as words. */
const CardWordsSchema = z.strictObject({
  card: CardIdSchema,
  /** The question, said; it gives nothing of the answer away. */
  ask: Said,
  choices: z.array(
    z.strictObject({
      id: ChoiceIdSchema,
      /** The choice, said, with nothing of whether it is right. */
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
type CardWords = z.infer<typeof CardWordsSchema>

/** What the model writes for a week's essay. */
const QuickfireWordsSchema = z.strictObject({
  week: z.string(),
  /** What the week is about, in a sentence or two, with no card's answer in it. */
  opening: Said,
  sets: z.array(
    z.strictObject({ set: z.string(), cards: z.array(CardWordsSchema) })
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

const COUNTED =
  "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|none|all|both|every|half|most)"
const NUMBER =
  "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|none|both)"

/**
 * Words that keep a score, which the essay never does: the plain ones a check
 * can know. Read only where the week is spoken of (`Where`), since a card's
 * teaching counts and judges things of its own.
 */
const SCORES = new RegExp(
  [
    `\\byou(?:['’]ve| have)? (?:got|had|picked|answered|missed)\\b[^.?!]*\\b${COUNTED}\\b[^.?!]*\\b(?:right|wrong|correct|correctly)\\b`,
    `\\byou(?:['’]ve| have)? missed ${COUNTED}\\b`,
    `\\b(?:right|wrong|correct) (?:on|about) ${COUNTED}(?: \\w+){0,2} (?:cards?|picks?|questions?)\\b`,
    `\\b${COUNTED} of (?:your|the|these|them)\\b[^.?!]*\\b(?:cards?|picks?|answers?|questions?)\\b[^.?!]*\\b(?:right|wrong|correct)\\b`,
    `\\b${NUMBER} (?:(?:cards?|picks?|answers?) )?(?:were |are )?(?:right|wrong|correct)(?=[,.;!]| and\\b|$)`,
    `\\b(?:you(?:['’]ve| have)? scored|your (?:score|grade)|a score of|out of (?:ten|twelve|10|12))\\b`,
  ].join("|"),
  "i"
)

/** Words that remark on a card left alone, which the essay never does (C2553): the plain ones, read where `SCORES` are. */
const REMARKS =
  /\b(?:unanswered|you skipped|you left [^.?!]{0,40}\b(?:blank|empty|alone|open)|(?:cards?|questions?|one|it) (?:had|has|got) no (?:pick|answer|reason)|no (?:pick|answer|reason) (?:on|for|to)|you (?:didn['’]t|did not|never) (?:pick|choose|chose|answer|answered|say|said))\b/i

/** Words that give a card's answer before it is told: the plain ones. A choice's letter is a capital, unlike "a". */
const TELLS =
  /(?<!\b(?:[Ii]f|[Ww]hat|[Ww]hether|[Ww]hen) )\b[Tt]he (?:right |correct )?answer(?:['’]s| is|:)|\b(?:right|correct) (?:one|choice|answer|option|pick)(?:['’]s| is|:) [A-F]\b|\b[A-F] is (?:right|correct|the (?:right|correct|answer))\b/

/** What a string is said about: the week and the owner, a card before its answer, or a card's teaching. */
type Where = "week" | "asking" | "teaching"

/** Every string the model wrote, by where it is. */
function written(
  words: QuickfireWords
): Array<{ at: string; text: string; of: Where }> {
  const out: Array<{ at: string; text: string; of: Where }> = [
    { at: "opening", text: words.opening, of: "week" },
    { at: "close", text: words.close, of: "week" },
  ]
  for (const { set, cards } of words.sets)
    for (const c of cards) {
      const at = `sets["${set}"].cards["${c.card}"]`
      out.push(
        { at: `${at}.ask`, text: c.ask, of: "asking" },
        { at: `${at}.proof`, text: c.proof, of: "teaching" }
      )
      if (c.reply !== undefined)
        out.push({ at: `${at}.reply`, text: c.reply, of: "week" })
      for (const choice of c.choices) {
        const one = `${at}.choices["${choice.id}"]`
        out.push(
          { at: `${one}.said`, text: choice.said, of: "asking" },
          { at: `${one}.why`, text: choice.why, of: "teaching" },
          { at: `${one}.note`, text: choice.note, of: "teaching" }
        )
      }
    }
  return out
}

const inOrder = (ids: ReadonlyArray<string>): string => ids.join(", ")

/** Every reason a set's words don't fit its cards. */
function setProblems(
  owed: SetOwed,
  words: QuickfireWords["sets"][number]
): Array<string> {
  const problems: Array<string> = []
  const wanted = inOrder(owed.cards.map(({ card }) => card.id))
  if (inOrder(words.cards.map(({ card }) => card)) !== wanted)
    problems.push(
      `sets["${owed.set}"].cards: write each card once, in order: ${wanted}`
    )
  for (const { card, reason } of owed.cards) {
    const at = `sets["${owed.set}"].cards["${card.id}"]`
    const wrote = words.cards.find((c) => c.card === card.id)
    if (wrote === undefined) continue
    const letters = inOrder(card.choices.map(({ id }) => id))
    if (inOrder(wrote.choices.map(({ id }) => id)) !== letters)
      problems.push(
        `${at}.choices: write each choice once, in order: ${letters}`
      )
    if (reason.kind !== "take" && wrote.reply !== undefined)
      problems.push(`${at}.reply: there is no reason to reply to; leave it out`)
    if (reason.kind === "take" && wrote.reply === undefined)
      problems.push(`${at}.reply: a reason was said; reply to it`)
  }
  return problems
}

/** Every reason the words don't fit what is owed. */
function wordsProblems(
  owed: EssayOwed,
  words: QuickfireWords,
  employers: ReadonlyArray<string>
): Array<string> {
  const problems: Array<string> = []
  if (words.week !== owed.week)
    problems.push(
      `week: it is "${words.week}", and the essay owed is ${owed.week}'s`
    )
  const sets = inOrder(owed.sets.map(({ set }) => set))
  if (inOrder(words.sets.map(({ set }) => set)) !== sets)
    problems.push(`sets: write each set once, in order: ${sets}`)
  for (const set of owed.sets) {
    const wrote = words.sets.find((w) => w.set === set.set)
    if (wrote !== undefined) problems.push(...setProblems(set, wrote))
  }
  for (const { at, text, of } of written(words)) {
    for (const name of employersIn(text, employers))
      problems.push(`${at}: names ${name}, a company; the essay names none`)
    if (of === "week" && SCORES.test(text))
      problems.push(`${at}: keeps a score; teach the card instead`)
    if (of === "week" && REMARKS.test(text))
      problems.push(
        `${at}: remarks on a card left alone; teach it as any other`
      )
    if ((of === "asking" || at === "opening") && TELLS.test(text))
      problems.push(`${at}: it is said before the answer, and tells one`)
  }
  return problems
}

type Card = { readonly kind: "quiz" | "flow"; readonly params: object }

const flowCard = (
  title: string,
  steps: ReadonlyArray<{ readonly label: string; readonly note: string }>
): Card => ({ kind: "flow", params: { kicker: "QUICKFIRE", title, steps } })

/** What the opening shows: how every card goes, in fixed words that fit. */
const shapeCard = (title: string): Card =>
  flowCard(title, [
    { label: "Pick one", note: "Each card asks, and says nothing yet." },
    { label: "Say why", note: "The reason, in the owner's own voice." },
    { label: "The answer", note: "What is right, why, and why not the rest." },
  ])

/** What the close shows: how to use the essay again. */
const againCard = flowCard("Coming back to it", [
  { label: "One language", note: "Each is a chapter of its own." },
  { label: "Pause and pick", note: "Before the answer is marked." },
  { label: "Say why", note: "Aloud, then hear if it holds." },
])

const shot = (id: string, spoken: object, card?: Card): object => ({
  id,
  picture: { kind: "card" },
  // Its take sets how long it holds.
  durationMs: 10_000,
  ...(card === undefined ? {} : { burnIns: [card] }),
  spoken,
})

/** A card's place: its set, its number there, and the chapter it opens, if it is its set's first. */
type Place = {
  readonly set: SetOwed
  readonly n: number
  readonly chapter: number | null
}

/** What Kokoro asks before the owner's take: about the pick, when the take speaks for it. */
const whyAsked = (pick: string | null, beforePick: boolean): string =>
  pick === null || beforePick ? "What do you say?" : `You picked ${pick}. Why?`

/**
 * A card's scenes: asked, the owner's reason when there is one to play, and
 * answered. A take in `leftOut` is said to be, not played.
 */
function cardShots(
  { set, n, chapter }: Place,
  { card, answer, pick, reason }: CardOwed,
  words: CardWords,
  leftOut: ReadonlySet<string>
): Array<object> {
  const topic = TOPIC_NAMES[set.topic]
  const id = `${set.topic}-${card.id}`
  const base = {
    kicker: `${topic} · card ${n} of ${set.cards.length}`.toUpperCase(),
    title: card.question,
    ...(card.code === undefined ? {} : { code: card.code.text }),
  }
  const say = (letter: string): CardWords["choices"][number] => {
    const found = words.choices.find((c) => c.id === letter)
    if (found === undefined) throw new Error(`${id}: no words for ${letter}`)
    return found
  }
  const right = say(answer.right)
  // The one picked first, since that is the one to clear up.
  const others = words.choices
    .filter((c) => c.id !== answer.right)
    .sort((a, b) => Number(b.id === pick) - Number(a.id === pick))
  const played =
    reason.kind === "take" && !leftOut.has(reason.take) ? reason : null
  const pickAsked = played !== null && !played.beforePick
  // A reason said before the pick stands before it, never as its reason.
  const changed = reason.kind !== "none" && reason.beforePick
  const told = [
    ...(pick !== null && !pickAsked && !changed ? [`You picked ${pick}.`] : []),
    ...(reason.kind === "unheard"
      ? ["You said why, and the recording couldn't be made out."]
      : []),
    ...(reason.kind === "take" && played === null
      ? [
          "You said why, at length: the recording is left out to keep this essay to its time, and home still has it.",
        ]
      : []),
    ...(pick !== null && changed ? [`After that, you picked ${pick}.`] : []),
    `The answer is ${right.id}: ${sentence(right.said)}`,
    sentence(right.why),
    ...(words.reply === undefined ? [] : [sentence(words.reply)]),
    ...others.map(
      (c) =>
        `Why not ${c.id}, ${c.said.replace(/[.!?]+$/, "")}? ${sentence(c.why)}`
    ),
    `How that's known: ${sentence(words.proof)}`,
  ]
  return [
    shot(
      id,
      {
        role: "scene",
        ...(chapter === null
          ? {}
          : { chapter: `Chapter ${chapter}. ${topic}.` }),
        narration: [
          `Card ${n}. ${sentence(words.ask)}`,
          ...words.choices.map((c) => `${c.id}: ${sentence(c.said)}`),
        ].join(" "),
      },
      { kind: "quiz", params: { ...base, choices: card.choices } }
    ),
    ...(played === null
      ? []
      : [
          shot(`${id}-why`, {
            role: "spoken",
            category: "questions",
            exchanges: [
              {
                ask: {
                  voice: "kokoro",
                  said: whyAsked(pick, played.beforePick),
                },
                answer: { voice: "owner", take: played.take },
              },
            ],
          }),
        ]),
    shot(
      `${id}-answer`,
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

/**
 * What the video's description says of the cards the essay doesn't teach:
 * each question and its answer on a line, as many as it holds, and how many
 * more there are. YouTube refuses `<` and `>`, so ‹ and › stand for them.
 */
function untaughtText(untaught: ReadonlyArray<Untaught>): string {
  const bytes = (text: string): number => new TextEncoder().encode(text).length
  const head = "Also asked this week, and not taught in the video:"
  const more = (n: number): string => `And ${n} more, kept at home.`
  const flat = (text: string): string =>
    text.replace(/\s+/g, " ").trim().replaceAll("<", "‹").replaceAll(">", "›")
  const lines = untaught.map(
    ({ topic, question, answer }) =>
      `${TOPIC_NAMES[topic]}: ${flat(question)} Answer: ${flat(answer)}`
  )
  for (let n = lines.length; ; n--) {
    const left = lines.length - n
    const text = [head, ...lines.slice(0, n), ...(left > 0 ? [more(left)] : [])]
    const whole = text.join("\n")
    if (n === 0 || bytes(whole) <= DESCRIPTION_MOST_BYTES) return whole
  }
}

/** What the close says of them; nothing when every card is taught. */
const untaughtSaid = (n: number): string =>
  n === 0
    ? ""
    : n === 1
      ? "One more card was asked this week. Its question and answer are in this video's description. "
      : `${n} more cards were asked this week. Their questions and answers are in this video's description. `

/** The week's cut list, for `parseCardsEssay` to read. */
function cutOf(
  owed: EssayOwed,
  words: QuickfireWords,
  stamp: { readonly commit: string; readonly date: string },
  leftOut: ReadonlySet<string>
): object {
  const [year = "", number = ""] = owed.week.split("-w")
  const when = `week ${Number(number)} of ${year}`
  const topics = inOrder(owed.sets.map(({ topic }) => TOPIC_NAMES[topic]))
  const shots = owed.sets.flatMap((set, s) =>
    set.cards.flatMap((card, i) => {
      const wrote = words.sets[s]?.cards[i]
      if (wrote === undefined) return []
      const place = { set, n: i + 1, chapter: i === 0 ? s + 1 : null }
      return cardShots(place, card, wrote, leftOut)
    })
  )
  return {
    schema: CUT_LIST_SCHEMA,
    title: `Quickfire, ${when}`,
    series: SERIES,
    look: "plain",
    voice: "read",
    stamp: {
      sources: [`paulgsc/some-ui@${stamp.commit}`],
      date: stamp.date,
    },
    ...(owed.untaught.length === 0
      ? {}
      : { description: untaughtText(owed.untaught) }),
    shots: [
      shot(
        "intro",
        {
          role: "intro",
          said: `This is Quickfire, ${when}: ${topics}. Short questions, easy to know and easy to forget. ${sentence(words.opening)} Each one is asked, then answered, with why. Pause and pick one before the answer comes.`,
        },
        shapeCard(`Quickfire, ${when}`)
      ),
      ...shots,
      shot(
        "close",
        {
          role: "close",
          said: `${untaughtSaid(owed.untaught.length)}${sentence(words.close)}`,
        },
        againCard
      ),
    ],
  }
}

/** The week the essay file `name` in the mailbox's `brief` folder is of; null for any other file. */
export const essayWeekOf = (name: string): string | null =>
  QUICKFIRE_KEY.exec(/^cards-essay-(.+)\.json$/.exec(name)?.[1] ?? "")?.[1] ??
  null

/** The takes to leave out until the rest fit `roomMs`: longest first, those of cards picked wrong last. */
function longestPast(
  takes: ReadonlyArray<{
    readonly take: string
    readonly ms: number
    readonly wrong: boolean
  }>,
  roomMs: number
): Array<string> {
  let ms = takes.reduce((sum, take) => sum + take.ms + TAKE_AROUND_MS, 0)
  const out: Array<string> = []
  for (const take of [...takes].sort(
    (a, b) => Number(a.wrong) - Number(b.wrong) || b.ms - a.ms
  )) {
    if (ms <= roomMs) break
    ms += LEFT_OUT_MS - take.ms - TAKE_AROUND_MS
    out.push(take.take)
  }
  return out
}

export type QuickfireEssay =
  | {
      readonly ok: true
      /** Its name in the mailbox's `brief` folder. */
      readonly name: string
      readonly body: CutList
      /** The takes left out to keep its length, for the routine to say. */
      readonly leftOut: ReadonlyArray<string>
    }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

/**
 * The essay of the week `owed`, from the model's `words`, or every problem.
 * `commit` is the some-ui commit the routine ran at, which every card is
 * stamped with, and `date` the day it is written.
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
  const key = `quickfire-${owed.week}-${date}`
  const made = (leftOut: ReadonlySet<string>): Parsed<CutList> =>
    parseCardsEssay(key, cutOf(owed, words, { commit, date }, leftOut))
  const whole = made(new Set())
  if (!whole.ok) return whole
  const takes = owed.sets.flatMap(({ cards }) =>
    cards.flatMap((card) =>
      card.reason.kind === "take"
        ? [{ ...card.reason, wrong: pickedWrong(card) }]
        : []
    )
  )
  // The estimate counts a spoken card's question and pauses, never its take.
  const teachingMs =
    estimatedCardsMs(whole.value) - takes.length * TAKE_AROUND_MS
  if (teachingMs > TEACHING_MOST_MS)
    return {
      ok: false,
      problems: [
        `the words run about ${(teachingMs / 60_000).toFixed(1)} minutes, and the teaching at most ${TEACHING_MOST_MS / 60_000}: keep to about ${owed.wordsPerCard} words a card, each choice's said counted twice, and the opening and close to a sentence or two`,
      ],
    }
  const leftOut = longestPast(takes, QUICKFIRE_MOST_MS - teachingMs)
  const essay = leftOut.length === 0 ? whole : made(new Set(leftOut))
  return essay.ok
    ? { ok: true, name: `cards-essay-${key}.json`, body: essay.value, leftOut }
    : essay
}
