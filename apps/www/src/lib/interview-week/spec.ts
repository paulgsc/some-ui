/**
 * The interview week played on the phone (IW5, paulgsc/some-ui#2936), as a
 * bundle (`@some-ui/voice-capture`'s `bundleMachine`): the brief before the
 * cards, one card per question and one per teleprompter read, a spoken take
 * on each, then every take looked over and sent home together. The machine
 * holds the bundle's rules (nothing leaves before Send, one take per card, a
 * delete before Send asks first); this is the week's spec over it:
 *
 * - **Two flows, one bundle** (#2931): the questions first, in the week's
 *   order, then its cards, each card's item named `read:<card>`. A question
 *   is never named `read` and an id has no colon (`@some-ui/interview-week`'s
 *   `readWeek`), so the two never meet.
 * - **A take names its week and what it answers**, IW1's refs: an answer is
 *   `<week>:<question>` and a read `<week>:read:<card>`, which is also its
 *   voice note's `ref` on home, said `of=interview` (`lib/home-link/voice-out`).
 * - **The draft is the week's**, named by the week's id.
 * - **Nothing must be said**: a question or card left unsaid goes as passed
 *   over, which the essay speaks to. Send needs one take at least, and closes
 *   at the week's deadline (`due`).
 * - **The week stays open until `due`**, as Rust Rounds' does (RR22): after a
 *   Send every card can be said, said again or said for the first time, and
 *   the week sent again. Each Send is kept on this phone beside the earlier
 *   ones (`./store`'s `interviewSent` only grow); home keeps the latest as
 *   its draft, and the draft standing at `due` is final (paulgsc/server#847).
 *   So each Send holds the whole week: a card sent before and not said since
 *   goes again with the take home already holds.
 * - **No typing.** An answer and a read are spoken.
 */
import type { InterviewWeek } from "@some-ui/interview-week"
import type {
  BundleDraft,
  BundleMachine,
  BundleSpec,
  BundleState,
  SendsAtHomeSaid,
} from "@some-ui/voice-capture"
import { bundleMachine, isPastDue, joinTakes } from "@some-ui/voice-capture"

import type { Rung } from "./ladder"

/** A take as a send names it. */
type Taken = { readonly take: string; readonly recordedAt: string }

/** A question's take as a send names it, with the rung it was said on when the phone knew (IW8). */
type Answered = Taken & { readonly question: string; readonly rung?: Rung }

/** A week's takes as sent, kept on this phone, in home's shape (`PUT /interview-weeks/:id/sent`). */
export type InterviewSent = {
  /** The week's id: `2026-w47`. */
  readonly week: string
  /** When it was sent, ISO. */
  readonly at: string
  /** Each question said, in the week's order, with its take. */
  readonly answers: ReadonlyArray<Answered>
  /** Each card read, in the week's order, with its take. */
  readonly reads: ReadonlyArray<Taken & { readonly card: string }>
  /** The questions not said, in the week's order. */
  readonly passed: ReadonlyArray<string>
  /** The cards not read, in the week's order. */
  readonly passedReads: ReadonlyArray<string>
}

/** What Send still needs: a take, or a week still open. */
type InterviewNeed = "nothing" | "closed"

export type InterviewKind = {
  readonly item: string
  readonly draft: BundleDraft
  readonly record: InterviewSent
  readonly edit: { readonly type: "none" }
  readonly context: null
  readonly need: InterviewNeed
}

export type InterviewState = BundleState<InterviewKind>

const READ = "read:"

/** A card's item in the bundle: `read:<card>`. */
export const readItem = (card: string): string => `${READ}${card}`

/** The card an item reads, or null for a question's. */
export const cardOf = (item: string): string | null =>
  item.startsWith(READ) ? item.slice(READ.length) : null

/** The week's items, in the order the cards come: the questions, then the reads. */
export const itemsOf = (
  week: Pick<InterviewWeek, "questions" | "cards">
): ReadonlyArray<string> => [
  ...week.questions.map(({ id }) => id),
  ...week.cards.map(({ id }) => readItem(id)),
]

/** What a take of `week`'s `item` answers: its voice note's `ref` (IW1). */
export const takeLine = (week: string, item: string): string =>
  `${week}:${item}`

/** Whether `at` is past the week's deadline. */
export const isClosed = (
  week: Pick<InterviewWeek, "due">,
  at: string
): boolean => isPastDue(week.due, at)

/**
 * A week's sends as home has them: the latest it holds, the latest made, and
 * whether home's own record said so (RR30).
 */
export type InterviewAtHome = SendsAtHomeSaid<InterviewSent>

/** Every take a send names, answers then reads. */
export const takesOf = (sent: InterviewSent): ReadonlyArray<string> => [
  ...sent.answers.map(({ take }) => take),
  ...sent.reads.map(({ take }) => take),
]

/** What `sent` says of `item`: its take and when it was recorded, if it holds one. */
export function sentTakeOf(
  sent: InterviewSent | null,
  item: string
): Taken | null {
  if (sent === null) return null
  const card = cardOf(item)
  return (
    (card === null
      ? sent.answers.find(({ question }) => question === item)
      : sent.reads.find((read) => read.card === card)) ?? null
  )
}

/** The ids a week asks, in its order. */
export type Asks = {
  readonly questions: ReadonlyArray<string>
  readonly cards: ReadonlyArray<string>
}

/**
 * Two sends of one week, joined (WJ1, #4049): `mine` with what `before`,
 * home's draft or this phone's own last send, holds that it doesn't, at
 * `mine`'s moment. The take recorded last stands (`joinTakes`), and a card is
 * passed over only when neither side says it.
 */
export function joinInterviews(
  before: InterviewSent,
  mine: InterviewSent,
  { questions, cards }: Asks
): InterviewSent {
  const answers = joinTakes(
    before.answers,
    mine.answers,
    ({ question }) => question
  )
  const reads = joinTakes(before.reads, mine.reads, ({ card }) => card)
  // One the week no longer asks is kept too, after the rest.
  const asked = [...new Set([...questions, ...answers.map((a) => a.question)])]
  const shown = [...new Set([...cards, ...reads.map((read) => read.card)])]
  return {
    week: mine.week,
    at: mine.at,
    answers: asked.flatMap((id) => answers.filter((a) => a.question === id)),
    reads: shown.flatMap((id) => reads.filter((read) => read.card === id)),
    passed: asked.filter((id) => !answers.some((a) => a.question === id)),
    passedReads: shown.filter((id) => !reads.some((read) => read.card === id)),
  }
}

function interviewSpec(week: InterviewWeek): BundleSpec<InterviewKind> {
  return {
    items: itemsOf(week),
    answersOf: takeLine,
    required: () => false,
    typing: false,
    typedMax: 0,
    withAnswers: (_draft, answers) => answers,
    fresh: (_id, at) => ({ id: week.id, at, typed: {}, later: [] }),
    edit: (draft) => draft,
    missing: (_draft, at, said) =>
      isClosed(week, at) ? "closed" : said === 0 ? "nothing" : null,
    resumesOnCards: () => false,
    record: (draft, answers, _passed, at, last): InterviewSent => {
      const none = { answers: [], reads: [], passed: [], passedReads: [] }
      const said = answers.flatMap(({ item, take }) =>
        take === null ? [] : [{ item, take: take.id, recordedAt: take.at }]
      )
      // A card sent before and not said since goes again as it went, joined
      // as home's draft is: the last send may hold another phone's answers.
      return joinInterviews(
        last ?? { week: draft.id, at, ...none },
        {
          week: draft.id,
          at,
          ...none,
          answers: said.flatMap(({ item, ...taken }) =>
            cardOf(item) === null ? [{ question: item, ...taken }] : []
          ),
          reads: said.flatMap(({ item, ...taken }) => {
            const card = cardOf(item)
            return card === null ? [] : [{ card, ...taken }]
          }),
        },
        {
          questions: week.questions.map(({ id }) => id),
          cards: week.cards.map(({ id }) => id),
        }
      )
    },
    idOf: (sent) => sent.week,
    named: takesOf,
    resends: true,
    closed: (_draft, at) => isClosed(week, at),
  }
}

/** The week's bundle: the shared machine over its spec. */
export const interviewMachine = (
  week: InterviewWeek
): BundleMachine<InterviewKind> => bundleMachine(interviewSpec(week))
