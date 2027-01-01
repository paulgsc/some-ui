/**
 * The last day known of a request or of a step booked for it, and whether it
 * has gone by (JC24, #4769): what has passed leaves every list of what to do,
 * and stays in Record and under its company's Earlier.
 *
 * What was said of it is read in order (`hear`), and the day is read from what
 * stands at the end: a word with no day changes no day, a call-off ends every
 * day before it, and a booking after one starts afresh.
 *
 * JT10 (promise, Change-Kind: story):
 * - Claim: nothing whose last day known has gone by, in Los Angeles, is on
 *   Today, in Coming up, over Interview's practice, in what waits on a
 *   company's page or card, or in an application's line of what waits on me
 *   (its card in Record keeps the way to the deck); each is in Record and under
 *   its company's Earlier still; one due today, with no day, or given a later
 *   day since, is where it was; work they gave no day for waits on me again
 *   once the day I planned it has gone by, as if I had planned none; and a
 *   rejection changes none of it (C1896).
 * - Family: the day to answer by, the day it is set for, or the last of those
 *   offered, each before, on or after today, alone, together or none; every
 *   order of what is said after (booked or moved for a day or none, settled,
 *   called off, answered, put aside, planned), before a day has gone or after;
 *   the kind of step, and the version of its deck; an ask matched or not, or
 *   replaced; and its job turned down after or not.
 * - Tolerance: where two emails book one step, the newest stands, so a second
 *   session before it is not told from a move. One I moved sooner than their
 *   day stays till theirs. One booked with no day goes by the last day known,
 *   unless it was said after that day. A planned screen with no deck yet is
 *   taken for a call, and goes by the plan. A list open past midnight holds
 *   still until it is opened again.
 * - Proof: `__tests__/last-day.test.ts`.
 */
import { addDays, pacificDay } from "@some-ui/core-utils"
import type {
  JobBrief,
  NextStepKind,
  Settlement,
  When,
} from "@some-ui/job-desk"
import {
  ownEnd,
  requestOf,
  setDayOf,
  settledIn,
  standingBriefs,
  stepOf,
} from "@some-ui/job-desk"

import type { JobEvent, JobsState, Outcome } from "./model"

/** Policy (JC4): how long a called-off step is said, in days. */
export const CALLED_OFF_DAYS = 7

/** What stands of each step mail speaks of, by the reply's id (`settledIn`). */
export const settledSteps = (
  state: JobsState
): ReadonlyMap<string, Settlement> =>
  settledIn(state.log.flatMap((e) => settlementOf(e) ?? []))

/** An event home recorded of a step from mail, as job-desk's file; null for any other. */
export function settlementOf(e: JobEvent): Settlement | null {
  if (e.type === "step-settled") {
    const { type: _type, source: _source, at: _at, ...rest } = e
    return { ...rest, schema: "some-ui.job-step/1" }
  }
  if (e.type === "step-booking") {
    const { type: _type, source: _source, at: sent, ...rest } = e
    return { ...rest, sent, schema: "some-ui.job-booking/1" }
  }
  return null
}

type AskEvent = Extract<JobEvent, { type: "outcome" | "mail-waiting" }>
type Word = Extract<
  JobEvent,
  { type: "step-settled" | "step-booking" | "answered" }
>

/** What the record has of one request: the email that asked, and all said of it since, in order. */
type Said = {
  readonly ask: AskEvent | undefined
  readonly words: ReadonlyArray<Word>
}

const indexed = new WeakMap<JobsState["log"], ReadonlyMap<string, Said>>()

/** All that is said of each request, by its id: read from the log once, since every list asks of every request. */
function saidIn(log: JobsState["log"]): ReadonlyMap<string, Said> {
  const found = indexed.get(log)
  if (found !== undefined) return found
  const asks = new Map<string, AskEvent>()
  const words = new Map<string, Array<Word>>()
  for (const e of log) {
    if (e.type === "outcome" || e.type === "mail-waiting") {
      if (!asks.has(e.id)) asks.set(e.id, e)
    } else if (
      e.type === "step-settled" ||
      e.type === "step-booking" ||
      e.type === "answered"
    ) {
      const held = words.get(e.outcomeId)
      if (held === undefined) words.set(e.outcomeId, [e])
      else held.push(e)
    }
  }
  const inOrder = (said: ReadonlyArray<Word>): ReadonlyArray<Word> =>
    said
      .map((word) => ({ word, at: Date.parse(word.at) }))
      // Two of one instant stand as `standingBooking` has them.
      .sort((x, y) => x.at - y.at || (x.word.id < y.word.id ? -1 : 1))
      .map(({ word }) => word)
  const said = new Map(
    [...new Set([...asks.keys(), ...words.keys()])].map((id) => [
      id,
      { ask: asks.get(id), words: inOrder(words.get(id) ?? []) },
    ])
  )
  indexed.set(log, said)
  return said
}

const decked = new WeakMap<
  JobsState["briefs"],
  ReturnType<typeof standingBriefs>
>()

/** The standing deck of the request `id` (`standingBriefs`), read once for each list of decks. */
function deckOf(
  { briefs }: JobsState,
  id: string
): ReturnType<ReturnType<typeof standingBriefs>["get"]> {
  const held = decked.get(briefs) ?? standingBriefs(briefs)
  decked.set(briefs, held)
  return held.get(id)
}

/** The day the step of the reply `outcomeId` is set for, by the newest word of it (`setDayOf`) but the events `without`, or null. */
export function setDayFor(
  state: JobsState,
  outcomeId: string,
  without: ReadonlyArray<string> = []
): string | null {
  const said = saidIn(state.log).get(outcomeId)
  if (said?.ask === undefined) return null
  return setDayOf({
    outcomeId,
    outcome: said.ask.event,
    sent: said.ask.at,
    deck: deckOf(state, outcomeId),
    mail: said.words.flatMap((e) =>
      without.includes(e.id) ? [] : (settlementOf(e) ?? [])
    ),
    answers: said.words.flatMap((e) =>
      e.type === "answered" && e.answer !== "later" ? [e] : []
    ),
  })
}

/** What stands of a request once all said of it is read in order. */
type Standing = {
  /** What kind of step its deck says it is, or null before a deck came. */
  readonly kind: NextStepKind | null
  /** The last day to answer by. */
  readonly answerBy: string | null
  /** The days they offered, until one is booked. */
  readonly offered: ReadonlyArray<string>
  /** The day they set or booked, and the one I said: each its newest. */
  readonly theirs: string | null
  readonly mine: string | null
  /**
   * `asked` till someone books it; `on` with when it was last said to be
   * booked for no day, where no day has been said since; `off` with the last
   * day it was set for, and when they called it off.
   */
  readonly is:
    | { readonly as: "asked" }
    | { readonly as: "on"; readonly undated: string | null }
    | {
        readonly as: "off"
        readonly was: string | null
        readonly at: string
      }
  /** Whether they booked it by a way to meet: a call, whatever they asked. */
  readonly isCall: boolean
  readonly isBookedByMail: boolean
}

/** The day `when` is over on. */
const endOf = (when: When): string => ownEnd(when).day

const latest = (...days: ReadonlyArray<string | null>): string | null =>
  days
    .filter((day) => day !== null)
    .sort()
    .at(-1) ?? null

/** The day of an instant, worked out only where one is compared. */
const dayOf = (at: string): string => pacificDay(new Date(at))

/** `day`, or null where it was said since that day to be booked, for no day: it is another. */
const unlessSince = (day: string | null, { is }: Standing): string | null =>
  is.as === "on" &&
  is.undated !== null &&
  day !== null &&
  dayOf(is.undated) > day
    ? null
    : day

const askedBy = new WeakMap<JobBrief, Standing>()

/** What the email itself says: a deck before the exact request has one day, whichever it is. Read once for each deck. */
function asAsked(deck: JobBrief | undefined): Standing {
  const held = deck === undefined ? undefined : askedBy.get(deck)
  if (held !== undefined) return held
  const request = deck === undefined ? null : requestOf(deck)
  const happens = request?.happens ?? null
  const standing: Standing = {
    kind: deck === undefined ? null : stepOf(deck).kind,
    answerBy:
      request !== null
        ? request.replyBy && endOf(request.replyBy)
        : deck === undefined
          ? null
          : stepOf(deck).until,
    offered: happens?.is === "offered" ? happens.times.map(endOf) : [],
    theirs: happens?.is === "set" ? endOf(happens.at) : null,
    mine: null,
    is: { as: "asked" },
    isCall: false,
    isBookedByMail: false,
  }
  if (deck !== undefined) askedBy.set(deck, standing)
  return standing
}

/** `held`, once `word` is said: one of no day changes no day, and a call-off ends every day before it. */
function hear(held: Standing, word: Word): Standing {
  const undated: Standing["is"] = { as: "on", undated: word.at }
  const dated: Standing["is"] = { as: "on", undated: null }
  if (word.type === "answered") {
    if (word.answer === "go") return { ...held, is: undated }
    if (word.answer !== "scheduled") return held
    return word.on === undefined
      ? { ...held, is: undated }
      : { ...held, mine: word.on, is: dated }
  }
  if (word.type === "step-settled") {
    // Any booking stands over one (`settledIn`), but it may still say it is on.
    if (word.settled !== "scheduled" || held.is.as === "off") return held
    if (word.on === undefined) return { ...held, is: undated }
    return held.isBookedByMail
      ? held
      : { ...held, theirs: word.on, offered: [], is: dated }
  }
  if (word.says === "cancelled") {
    const was =
      held.is.as === "off"
        ? held.is.was
        : unlessSince(
            latest(held.theirs, held.mine) ?? latest(...held.offered),
            held
          )
    return {
      ...held,
      answerBy: null,
      offered: [],
      theirs: null,
      mine: null,
      is: { as: "off", was, at: word.at },
      isBookedByMail: true,
    }
  }
  const { at, mode, join } = word.appointment
  return {
    ...held,
    ...(at === null
      ? { is: undated }
      : { theirs: endOf(at), offered: [], is: dated }),
    isCall: held.isCall || mode !== null || join !== null,
    isBookedByMail: true,
  }
}

/** When a request is over, as what stands of it tells. */
type Until = {
  /** The last day known, or null where none tells. */
  readonly day: string | null
  /** The day I planned work they gave no day for, which is over on none. */
  readonly plan: string | null
  readonly isOff: boolean
}

const NEVER: Until = { day: null, plan: null, isOff: false }

/** Whether a step is a call or an interview to meet on a day: by its kind, or by how they booked it, a test aside. */
const isMeeting = (
  kind: NextStepKind | null,
  event: Outcome,
  isCall: boolean
): boolean =>
  kind === "interview" ||
  kind === "phone-screen" ||
  (kind === null && (event === "interview" || event === "screen")) ||
  (kind !== "assessment" && isCall)

function untilOf(state: JobsState, id: string): Until {
  const said = saidIn(state.log).get(id)
  if (said?.ask === undefined) return NEVER
  const stands = said.words.reduce(hear, asAsked(deckOf(state, id)))
  const { kind, answerBy, offered, theirs, mine, is, isCall } = stands
  if (is.as === "off")
    // One that had no day is said for as long as any called off.
    return {
      ...NEVER,
      day: is.was ?? addDays(dayOf(is.at), CALLED_OFF_DAYS),
      isOff: true,
    }
  // Over only past both their day and mine, since my answer stands (C3091);
  // booked, a call or an interview has no day left to answer by.
  if (is.as === "on" && isMeeting(kind, said.ask.event, isCall))
    return {
      ...NEVER,
      day: unlessSince(latest(theirs, mine) ?? latest(...offered), stands),
    }
  const due = latest(theirs, answerBy, ...offered)
  // With no day of theirs, a plan of mine that slipped ends nothing, unless
  // what my mail said last is that it is over: done, lapsed, or called off.
  const isTheirsOver =
    said.words.some(
      (w) => w.type === "step-settled" && w.settled !== "scheduled"
    ) ||
    said.words.filter((w) => w.type === "step-booking").at(-1)?.says ===
      "cancelled"
  return due === null && !isTheirsOver
    ? { ...NEVER, plan: unlessSince(mine, stands) }
    : { ...NEVER, day: unlessSince(latest(due, mine), stands) }
}

const known = new WeakMap<JobsState, Map<string, Until>>()

/** `untilOf`, worked out once for each `state`. */
function untilIn(state: JobsState, id: string): Until {
  const held = known.get(state) ?? new Map<string, Until>()
  known.set(state, held)
  const found = held.get(id) ?? untilOf(state, id)
  held.set(id, found)
  return found
}

/** The last day known of the request `id`, or null with none. */
export const lastDay = (state: JobsState, id: string): string | null =>
  untilIn(state, id).day

/** Whether the last day known of the request `id` has gone by on `today`. */
export const hasPassed = (
  state: JobsState,
  id: string,
  today: string
): boolean => (lastDay(state, id) ?? today) < today

/** Whether they called the request `id` off, and no one has booked it since. */
export const isCalledOff = (state: JobsState, id: string): boolean =>
  untilIn(state, id).isOff

/** Whether the day I planned the work `id` asks, which they gave no day for, has gone by on `today`. */
export const isPlanSlipped = (
  state: JobsState,
  id: string,
  today: string
): boolean => (untilIn(state, id).plan ?? today) < today
