/**
 * What the model writes for a week of Quickfire's essay (QF4,
 * paulgsc/some-ui#4473), and every reason its words are refused. `./essay`
 * says what the essay is, and puts them in it.
 *
 * What no check here can tell: that the opening, a question or a choice gives
 * no answer away, and that nothing keeps a score or remarks on a card left
 * alone. `SCORES`, `REMARKS` and `TELLS` know the plain ways of saying so,
 * and are kept to phrases that teach nothing. None refuses a card's teaching:
 * its reasons, its proof and the reply to the owner are read by none of them.
 * An opening or close can be, as "Of two promises, one is left unanswered."
 * is, and is written another way. Whoever writes or reviews the words reads
 * for the rest.
 */
import { EMPLOYERS, employersIn } from "@interview-week/lib/monday/employers"
import type { EssayOwed, SetOwed } from "@interview-week/lib/quickfire/owed"
import { CardIdSchema, ChoiceIdSchema } from "@interview-week/lib/quickfire/set"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import { z } from "zod"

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
export type CardWords = z.infer<typeof CardWordsSchema>

/** What the model writes for a week's essay. */
export const QuickfireWordsSchema = z.strictObject({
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

const NUMBER =
  "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"

/** Words that keep a score, in what is said of the week: the plain ones. */
const SCORES = new RegExp(
  [
    `\\byou(?:['’]ve| have)? (?:got|had|picked|answered|missed) (?!right|wrong)[^.?!,]*\\b(?:right|wrong|correct|correctly)\\b`,
    `\\byou(?:['’]ve| have)? missed ${NUMBER}(?= (?:cards?|picks?|questions?)\\b|[.,;!]|$)`,
    `\\byou were (?:right|wrong|correct) (?:on|about)\\b[^.?!]*\\b(?:cards?|picks?|questions?)\\b`,
    `\\b(?:cards?|picks?|answers?|(?:all|none|most|half|both|${NUMBER}) of (?:them|yours)|only ${NUMBER}) (?:was|were) (?:right|wrong|correct)\\b`,
    `\\b${NUMBER} (?:right|correct),? (?:and )?${NUMBER} wrong\\b`,
    `\\b${NUMBER} out of ${NUMBER}\\b`,
    `\\b(?:you(?:['’]ve| have)? scored|your (?:score|grade)|a score of)\\b`,
  ].join("|"),
  "i"
)

/** Words that remark on a card left alone, in what is said of the week (C2553): the plain ones. */
const REMARKS = new RegExp(
  [
    `\\b(?:cards?|questions?)\\b[^.?!]{0,20}\\bunanswered\\b`,
    // "One was left unanswered." is a card; "One promise is left unanswered." isn't.
    `\\b${NUMBER}(?: of (?:them|yours|these|those))?(?: (?:that|was|were|is|are|went|goes|has|have|had|been|gone|stays|stayed|remains?|still|left))* unanswered\\b`,
    `\\byou skipped\\b`,
    `\\byou left [^.?!]{0,40}\\b(?:blank|empty|alone|open|unanswered)\\b`,
    `\\b(?:cards?|questions?) (?:was|were) left\\b`,
    `\\b(?:cards?|questions?) (?:was|were)(?:n['’]t| not) (?:picked|answered)\\b`,
    `\\b(?:cards?|questions?) (?:had|has|got) no (?:pick|answer|reason)\\b`,
    `\\bno (?:pick|answer|reason) (?:on|for) the (?:\\w+ )?(?:card|question)\\b`,
    `\\byou (?:didn['’]t|did not|never) (?:pick|choose|answer|say)\\b[^.?!,]*\\b(?:cards?|questions?|why|${NUMBER})\\b`,
  ].join("|"),
  "i"
)

/** Words that give a card's answer before it is told: the plain ones. A choice's letter is a capital, unlike "a". */
const TELLS =
  /\banswer(?: here)?(?:['’]s| is|:) [A-F]\b|\b(?:right|correct) (?:one|choice|option|pick)(?: here)?(?:['’]s| is|:) [A-F]\b|\b[A-F] is (?:right|correct|the (?:right|correct|answer))\b|\bthis (?:one )?is the (?:right|correct|wrong)\b/

/** What a string is said about: the whole week, a card before its answer, or a card's teaching. */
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
        out.push({ at: `${at}.reply`, text: c.reply, of: "teaching" })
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

/** Ids as a list to read. */
export const inOrder = (ids: ReadonlyArray<string>): string => ids.join(", ")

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
export function wordsProblems(
  owed: EssayOwed,
  words: QuickfireWords,
  /** The owner's own employers, added to the closed list. */
  resumeEmployers: ReadonlyArray<string>
): Array<string> {
  const employers = [...EMPLOYERS, ...resumeEmployers]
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
    if (of !== "teaching" && TELLS.test(text))
      problems.push(`${at}: it is said before the answer, and tells one`)
  }
  return problems
}
