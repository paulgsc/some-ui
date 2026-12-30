/**
 * The interview week's exchange with home (IW5; home's half is
 * paulgsc/server#847, `handlers/interview_weeks.rs`), pure over a `HomeCall`
 * and what this phone keeps (`./store`). The weeks are read beside the lanes
 * (`lib/home-link/jobs-reads`); the Jobs lane takes the sends
 * (`lib/home-link/interview.ts`).
 *
 * - **The weeks** (`exchangeInterviewWeeks`): `GET /interview-weeks`, then
 *   each week this phone lacks, newest first, at most
 *   `WEEK_READS_PER_EXCHANGE` a run, through `readWeek`
 *   (`@some-ui/interview-week`), the one door a week comes in by. A week is
 *   the routine's: the phone never writes one. The first copy read of an id
 *   is the one kept; a week the phone can't read is not read again, and one
 *   home can't give gives way to the next (TRN1, core-utils' `turns`).
 * - **The sends** (`interviewGoing`): the latest send of each week, to
 *   `PUT /interview-weeks/:id/sent`, known by its `at` (voice-capture's
 *   `weekSendKey`), as `./spec` says how a week resends, joined with home's
 *   draft of the week first (`interviewDraft`, `lib/home-link/week-sends`). Nothing goes once the week's deadline has passed
 *   on this phone's clock, since home refuses it then. Earlier sends stay on
 *   this phone and go nowhere.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import {
  BUSY,
  readAs,
  turnsByOwner,
  unexpectedAnswer,
} from "@some-ui/core-utils"
import { readWeek } from "@some-ui/interview-week"
import { latestSend, weekSendKey } from "@some-ui/voice-capture"
import { z } from "zod"

import { RUNGS } from "./ladder"
import type { Asks, InterviewSent } from "./spec"
import { isClosed } from "./spec"
import type { HeldInterview, InterviewsHeld, InterviewsStore } from "./store"
import { heldWeeks, interviewSent } from "./store"

const WEEKS_PATH = "/interview-weeks"

/** A week's own route, which its record and its send follow. */
export const weekPath = (id: string): string =>
  `${WEEKS_PATH}/${encodeURIComponent(id)}`

/** How many weeks one exchange reads from home, at most. */
const WEEK_READS_PER_EXCHANGE = 4

/** Whose turn it is to be read: one home can't give keeps none behind it (TRN1). */
const turnsOf = turnsByOwner(WEEK_READS_PER_EXCHANGE)

/** The week this phone holds under `id`, if it holds one. */
const heldInterview = (
  held: InterviewsHeld,
  id: string
): HeldInterview | null =>
  held.weeks.find((each) => each.week.id === id) ?? null

const ListSchema = z.object({
  weeks: z.array(z.object({ id: z.string(), sha256: z.string() })),
})

const WeekSchema = z.object({
  id: z.string(),
  sha256: z.string(),
  week: z.unknown(),
})

const FORGOTTEN: HomeExchanged = { kind: "forgotten" }

/** One exchange through `send`: the weeks home holds that this phone lacks come back. */
export async function exchangeInterviewWeeks(
  store: InterviewsStore,
  send: HomeCall
): Promise<HomeExchanged> {
  const list = await send("GET", WEEKS_PATH)
  if (list.status === 401) return FORGOTTEN
  if (list.status !== 200) {
    return unexpectedAnswer("the interview weeks", list.status)
  }
  const listed = readAs(ListSchema, list.body)
  if (listed === null) {
    return { kind: "failed", why: "the interview weeks: unreadable" }
  }
  const held = store.held()
  const lacking = listed.weeks.filter(
    ({ id, sha256 }) =>
      !held.unread.includes(`${id}@${sha256}`) &&
      heldInterview(held, id) === null
  )
  const turns = turnsOf(store)
  const toRead = turns
    .next(lacking.map(({ id }) => id))
    .flatMap((id) => lacking.filter((each) => each.id === id).slice(0, 1))

  let failed: number | null = null
  for (const { id, sha256 } of toRead) {
    // Before the answer: one that never comes ends this exchange, not the next.
    turns.asked(id)
    const answer = await send("GET", weekPath(id))
    if (answer.status === 401) return FORGOTTEN
    // Home asks to be left alone: the rest keep their turns.
    if (BUSY.has(answer.status)) {
      return unexpectedAnswer("an interview week", answer.status)
    }
    if (answer.status === 404) continue
    if (answer.status !== 200) {
      failed ??= answer.status
      continue
    }
    const from = readAs(WeekSchema, answer.body)
    const reading = from === null ? null : readWeek(from.week)
    const now = store.held()
    if (heldInterview(now, id) !== null) continue
    const next: InterviewsHeld =
      from !== null && reading?.ok === true && reading.week.id === id
        ? {
            ...now,
            weeks: [...now.weeks, { week: reading.week, sha256: from.sha256 }],
          }
        : { ...now, unread: [...now.unread, `${id}@${sha256}`] }
    if (!store.hold(next)) return { kind: "failed", why: "fault" }
  }
  return failed === null
    ? { kind: "synced" }
    : unexpectedAnswer("an interview week", failed)
}

const TakenAtHome = {
  take: z.string().nullable(),
  recordedAt: z.string().nullable(),
}

const RecordSchema = z.object({
  closed: z.boolean(),
  sent: z.object({ at: z.string() }).nullable(),
  questions: z.array(
    z.object({
      question: z.string(),
      ...TakenAtHome,
      rung: z.enum(RUNGS).nullish(),
    })
  ),
  cards: z.array(z.object({ card: z.string(), ...TakenAtHome })),
})

/** A week as home's record has it: what it asks, and the send that stands, null when home holds none. */
export type InterviewDraft = {
  readonly asks: Asks
  /** Home's clock is past the deadline. */
  readonly closed: boolean
  readonly sent: InterviewSent | null
}

/**
 * Home's draft of week `week`, read back from its record's `body`
 * (paulgsc/server `GET /interview-weeks/:id/record`, `InterviewRecord`), so
 * the phone joins it with its own before it sends (WJ1, #4049); null for one
 * this phone can't read.
 */
export function interviewDraft(
  week: string,
  body: string
): InterviewDraft | null {
  const record = readAs(RecordSchema, body)
  if (record === null) return null
  const asks: Asks = {
    questions: record.questions.map(({ question }) => question),
    cards: record.cards.map(({ card }) => card),
  }
  const { closed } = record
  if (record.sent === null) return { asks, closed, sent: null }
  const answers = record.questions.flatMap(
    ({ question, take, recordedAt, rung }) =>
      take === null || recordedAt === null
        ? []
        : [
            {
              question,
              take,
              recordedAt,
              ...(rung === null || rung === undefined ? {} : { rung }),
            },
          ]
  )
  const reads = record.cards.flatMap(({ card, take, recordedAt }) =>
    take === null || recordedAt === null ? [] : [{ card, take, recordedAt }]
  )
  return {
    asks,
    closed,
    sent: {
      week,
      at: record.sent.at,
      answers,
      reads,
      passed: asks.questions.filter(
        (id) => !answers.some(({ question }) => question === id)
      ),
      passedReads: asks.cards.filter(
        (id) => !reads.some(({ card }) => card === id)
      ),
    },
  }
}

/** A send that goes home: where, and the body it goes as. */
export type InterviewGoing = {
  /** `weekSendKey`: the week and when it was sent. */
  readonly id: string
  readonly path: string
  readonly wire: InterviewSent
}

/** The latest send of each week still open at `at` (milliseconds since the epoch). */
export function interviewGoing(
  storage: KeyedStorage | null,
  at: number
): Array<InterviewGoing> {
  const sends = interviewSent(storage).list() ?? []
  const held = heldWeeks(storage).held()
  const now = new Date(at).toISOString()
  return [...new Set(sends.map(({ week }) => week))]
    .flatMap((id) => {
      const sent = latestSend(sends.filter(({ week }) => week === id))
      return sent === null ? [] : [sent]
    })
    .filter((sent) => {
      const of = heldInterview(held, sent.week)
      return of === null || !isClosed(of.week, now)
    })
    .map((sent) => ({
      id: weekSendKey(sent),
      path: `${weekPath(sent.week)}/sent`,
      wire: sent,
    }))
}
