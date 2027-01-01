/**
 * The last day known of a request or of a step booked for it, and whether it
 * has gone by (JC24, #4769): what has passed leaves every list of what to do,
 * and stays in Record and under its company's Earlier.
 *
 * JT10 (promise, Change-Kind: story):
 * - Claim: nothing whose last day known has gone by, in Los Angeles, is on
 *   Today, in Coming up, over Interview's practice, in what waits on a
 *   company's page or card, or in an application's line of what waits on me
 *   (its card in Record keeps the way to the deck); each is in Record and under its company's Earlier still; one due today,
 *   with no day, or given a later day since, is where it was; work they gave no
 *   day for waits on me again once the day I planned it has gone by, as if I
 *   had planned none; and a rejection changes none of it (C1896).
 * - Family: the day to answer by, the day it is set for, or the last of those
 *   offered, each before, on or after today, alone, together or none; who said
 *   the day (the email that asked, a booking, a move, me) and in what order;
 *   called off or not; my answer, put aside among them; a day I planned before, on or
 *   after today; the kind of step; an
 *   ask matched or not, or replaced; and its job turned down after or not.
 * - Tolerance: where two emails book one step, the newest stands, so a second
 *   session before it is not told from a move. One I moved sooner than their
 *   day stays till theirs. One booked with no day goes by the last day known,
 *   unless it was said after that day, and stays where none is, or where
 *   its deck is from before the exact request. A list
 *   open past midnight holds still until it is opened again.
 * - Proof: `__tests__/last-day.test.ts`.
 */
import { addDays, pacificDay } from "@some-ui/core-utils"
import type { NextStepKind, Settlement, When } from "@some-ui/job-desk"
import {
  ownEnd,
  requestOf,
  setDayOf,
  settledIn,
  standingAnswers,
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

/** The day the step of the reply `outcomeId` is set for, by the newest word of it (`setDayOf`) but the events `without`, or null. */
export function setDayFor(
  state: JobsState,
  outcomeId: string,
  without: ReadonlyArray<string> = []
): string | null {
  const event = state.log.find((e) => e.id === outcomeId)
  if (event?.type !== "outcome" && event?.type !== "mail-waiting") return null
  return setDayOf({
    outcomeId,
    outcome: event.event,
    sent: event.at,
    deck: standingBriefs(state.briefs).get(outcomeId),
    mail: state.log.flatMap((e) =>
      without.includes(e.id) ? [] : (settlementOf(e) ?? [])
    ),
    answers: state.log.flatMap((e) =>
      e.type === "answered" && e.answer !== "later" ? [e] : []
    ),
  })
}

/** Whether a step is a call or an interview to meet on a day: by its kind, or by how my mail books it, a test aside. */
const isMeeting = (
  kind: NextStepKind | null,
  event: Outcome,
  own: ReadonlyArray<Settlement>
): boolean =>
  kind === "interview" ||
  kind === "phone-screen" ||
  (kind === null && (event === "interview" || event === "screen")) ||
  (kind !== "assessment" &&
    own.some(
      (e) =>
        e.schema === "some-ui.job-booking/1" &&
        e.says === "booked" &&
        (e.appointment.mode !== null || e.appointment.join !== null)
    ))

/** The day `when` is over on. */
const endOf = (when: When): string => ownEnd(when).day

const daysIn = (e: Settlement | undefined): ReadonlyArray<string> => {
  if (e === undefined) return []
  if (e.schema === "some-ui.job-booking/1")
    return e.says === "booked" && e.appointment.at !== null
      ? [endOf(e.appointment.at)]
      : []
  return e.settled === "scheduled" && e.on !== undefined ? [e.on] : []
}

const latest = (days: ReadonlyArray<string>): string | null =>
  [...days].sort().at(-1) ?? null

/** What the record has of when the request `id` is over. */
type Until = {
  /** The last day known, or null where none tells. */
  readonly day: string | null
  /** The day I planned work they gave no day for, which is over on none. */
  readonly plan: string | null
}

const until = (day: string | null): Until => ({ day, plan: null })

function untilOf(state: JobsState, id: string): Until {
  const event = state.log.find((e) => e.id === id)
  if (event?.type !== "outcome" && event?.type !== "mail-waiting")
    return until(null)
  const deck = standingBriefs(state.briefs).get(id)
  const request = deck === undefined ? null : requestOf(deck)
  const step = deck === undefined ? null : stepOf(deck)
  const happens = request?.happens ?? null
  const asked = happens?.is === "set" ? [endOf(happens.at)] : []
  const offered = happens?.is === "offered" ? happens.times.map(endOf) : []
  const own = state.log.flatMap((e) => {
    const said = settlementOf(e)
    return said?.outcomeId === id ? [said] : []
  })
  const stands = settledIn(own).get(id)
  const booking = stands?.schema === "some-ui.job-booking/1" ? stands : null
  const answer = standingAnswers(
    state.log.flatMap((e) =>
      e.type === "answered" && e.answer !== "later" && e.outcomeId === id
        ? [e]
        : []
    )
  ).get(id)
  const given =
    answer?.answer === "scheduled" && answer.on !== undefined ? [answer.on] : []

  const theirs = daysIn(stands)
  const isTheirs =
    booking?.says === "booked" ||
    (stands !== undefined &&
      "settled" in stands &&
      stands.settled === "scheduled")
  const isBooked =
    answer === undefined
      ? isTheirs
      : answer.answer === "scheduled" || answer.answer === "go"
  // Booked with no day, said once the last one known had gone: for another.
  const undated = [
    ...(isBooked && given.length === 0 && answer !== undefined
      ? [answer.at]
      : []),
    ...(booking?.says === "booked" && theirs.length === 0
      ? [booking.sent]
      : []),
  ].map((at) => pacificDay(new Date(at)))
  const unlessSince = (day: string | null): string | null =>
    day !== null && undated.some((said) => said > day) ? null : day

  const isOff = booking?.says === "cancelled"
  // Called off since I last spoke: it was for the last day it ever had, and
  // one that had none is said for as long as any other called off.
  if (
    isOff &&
    (answer === undefined || Date.parse(answer.at) <= Date.parse(booking.sent))
  )
    return until(
      unlessSince(
        latest([...own.flatMap(daysIn), ...given, ...asked, ...offered])
      ) ?? addDays(pacificDay(new Date(booking.sent)), CALLED_OFF_DAYS)
    )

  // Theirs, as booked or else as first asked, and mine: over only past both,
  // whoever spoke last, since my answer stands (C3091). Called off, what they
  // first asked for is no day of it.
  const set = setDayFor(state, id)
  const dated = [
    ...(set === null ? [] : [set]),
    ...(theirs.length > 0 || isOff ? theirs : asked),
  ]
  const meets = latest([...dated, ...given]) ?? (isOff ? null : latest(offered))
  // I have answered a call or an interview that is booked: only its own day is
  // left. One of no day is over on none, and the one day of a deck before the
  // exact request may be the day to answer by.
  if (isBooked && isMeeting(step?.kind ?? null, event.event, own)) {
    const isDated = given.length > 0 || theirs.length > 0
    return until(
      !isDated && deck !== undefined && request === null
        ? null
        : unlessSince(meets)
    )
  }
  // A deck before the exact request has one day, whichever it is.
  const by = request?.replyBy ?? null
  const replyBy = request === null ? step?.until : by && endOf(by)
  // A plan of mine to do a test sets aside none of the days they offered.
  const offers = theirs.length > 0 || isOff ? [] : offered
  const due = latest([
    ...dated,
    ...(typeof replyBy === "string" ? [replyBy] : []),
    ...offers,
  ])
  // With no day of theirs, a plan of mine that slipped ends nothing.
  const [plan = null] = given
  if (due === null && plan !== null && (stands === undefined || isTheirs))
    return { day: null, plan }
  return until(unlessSince(latest([due, plan].filter((one) => one !== null))))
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

/** Whether the day I planned the work `id` asks, which they gave no day for, has gone by on `today`. */
export const isPlanSlipped = (
  state: JobsState,
  id: string,
  today: string
): boolean => (untilIn(state, id).plan ?? today) < today
