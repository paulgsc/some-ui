import { assertNever } from "@some-ui/core-utils"

import type { Applications, StepAnswer } from "./applications"
import type { JobBooking } from "./booking"
import { BOOKING_SCHEMA, standingBooking } from "./booking"
import type { JobBrief } from "./brief"
import { isBriefFileFor, requestOf, stepOf } from "./brief"
import type { OwedInput } from "./brief-owed"
import type { MailEvent } from "./mail"
import { laDay, settledIn, STEP_SCHEMA, stepState } from "./step"
import { WAITING_OUTCOMES } from "./waiting"
import { ownDay } from "./when"

/** What tells whether an ask is over, beside the files kept of mail. */
export type OverInput = Pick<OwedInput, "mail" | "recorded" | "held"> & {
  /** Today in America/Los_Angeles. */
  readonly today: string
  /** The picks I took (`applicationsOf`), each a sending of its job. */
  readonly picks: ReadonlyArray<
    Pick<Applications["picks"][number], "day" | "fingerprint">
  >
  /** The deck that stands of each ask (`standingBriefs`). */
  readonly decks: ReadonlyMap<string, JobBrief>
  /** The answer of mine that stands to each (`standingAnswers`). */
  readonly answers: ReadonlyMap<string, StepAnswer>
  /** The asks a later one took the place of that are over (`movedOn`). */
  readonly replaced: ReadonlySet<string>
  /** The outcomes I took back (`withdrawnIn`). */
  readonly withdrawn: ReadonlySet<string>
}

/** When something came: its instant, or only its day for what I recorded. */
type Came = { readonly on: string; readonly sent?: string }

/** Whether `a` surely came after `b`: a day alone only on a later one. */
const isAfter = (a: Came, b: Came): boolean =>
  a.sent !== undefined && b.sent !== undefined
    ? Date.parse(a.sent) > Date.parse(b.sent)
    : a.on > b.on

/**
 * The day a deck's step is set for: the exact request's own, or, of a call or
 * an interview before it, the one day it names, which may be that.
 */
function setIn(deck: JobBrief): string | null {
  const request = requestOf(deck)
  if (request !== null)
    return request.happens?.is === "set" ? ownDay(request.happens.at) : null
  const { kind, on } = stepOf(deck)
  return kind === "interview" || kind === "phone-screen" ? on : null
}

/** Every day a deck names, offered ones too, in my own days. */
export function daysOf(deck: JobBrief): ReadonlyArray<string> {
  const { by, on, until } = stepOf(deck)
  const happens = requestOf(deck)?.happens ?? null
  const times =
    happens === null ? [] : happens.is === "set" ? [happens.at] : happens.times
  return [by, on, until, ...times.map(ownDay)].filter((day) => day !== null)
}

/**
 * Whether an ask or a booking read from mail waits on me no more, so its
 * email may go (`./trash`; #4714, C3167, C3168). Whether a booking's email
 * holds more than was kept (a file, a number to dial) isn't known, so while
 * something is booked ahead every email of that step stays.
 *
 * TM3 (promise, Change-Kind: story):
 * - Claim: while something of a step is booked or planned for today or later, or
 *   booked for a day my mail doesn't say, no email of it is over, but for a
 *   call-off, one I let pass and one whose application ended since. Else an ask is over
 *   once it is done or called off; once it lapsed or is scheduled, when every
 *   day known of it has passed, its deck's among them, or the day it lapsed by where none was ever written; once a later ask took
 *   its place, each leaving nothing behind (`isWhole`) or over itself; and
 *   once its application ended (`hasEnded`). One done with a file stays till
 *   every day its deck names has passed, or goes at once where it names none. An offer is over only let pass or
 *   lapsed: its terms are nowhere else.
 * - Family: where a step stands, by my answer, my mail's word or both; each
 *   booking of it, one or several, before or after my answer; its deck (none,
 *   one naming no day, one of an older version, the exact request); each day
 *   before, on or after today, by Los Angeles; what took its place; and what
 *   came of its application, before or after it, by mail or on the phone,
 *   taken back or not.
 * - Tolerance: a deck misread, or a second ask missed, is the check's. A call-off
 *   ends whatever was booked before it, since it doesn't say which. A pick
 *   taken and a confirmation of its job are one sending.
 * - Proof: `__tests__/over.test.ts`.
 */
export function overIn({
  mail,
  recorded,
  held,
  today,
  picks,
  decks,
  answers,
  replaced,
  withdrawn,
}: OverInput): (e: MailEvent) => boolean {
  const settled = settledIn(mail)
  /** What stands of a step's bookings, even where my mail showed it done. */
  const bookingOf = (id: string): JobBooking | null =>
    standingBooking(
      mail.flatMap((e) =>
        e.schema === BOOKING_SCHEMA && e.outcomeId === id ? [e] : []
      )
    )
  const outcomes = mail.flatMap((e) =>
    e.schema === "some-ui.job-outcome/1" && !withdrawn.has(e.id) ? [e] : []
  )
  const byHand = recorded
    .flatMap((d) => d.outcomes)
    .filter((o) => !withdrawn.has(o.id))
  const isAsk = (read: string): boolean =>
    WAITING_OUTCOMES.some((ask) => ask === read)
  const offers = new Set(
    mail.flatMap((e) => ("outcome" in e && e.outcome === "offer" ? [e.id] : []))
  )
  const isMeeting = (id: string): boolean =>
    mail.some(
      (e) =>
        e.id === id &&
        "outcome" in e &&
        (e.outcome === "interview" || e.outcome === "screen")
    )
  const jobOf = (id: string): string | null =>
    outcomes.find((o) => o.id === id)?.fingerprint ?? null
  const isPast = (days: ReadonlyArray<string>): boolean =>
    days.length > 0 && days.every((day) => day < today)

  /** What my mail has booked of a step: its day, or null when it doesn't say; undefined with nothing booked. */
  const bookedDay = (id: string): string | null | undefined => {
    const booking = bookingOf(id)
    if (booking === null) {
      const said = settled.get(id)
      return said?.schema === STEP_SCHEMA && said.settled === "scheduled"
        ? (said.on ?? null)
        : undefined
    }
    if (booking.says === "cancelled") return undefined
    const { at } = booking.appointment
    return at === null ? null : ownDay(at)
  }
  /** Every day booked of a step since it was last called off: two may both stand. */
  const bookedDaysOf = (id: string): ReadonlyArray<string> => {
    const said = mail.flatMap((e) =>
      e.schema === BOOKING_SCHEMA && e.outcomeId === id ? [e] : []
    )
    const off = Math.max(
      ...said.map((e) => (e.says === "cancelled" ? Date.parse(e.sent) : 0)),
      0
    )
    return said.flatMap((e) =>
      e.says === "booked" &&
      e.appointment.at !== null &&
      Date.parse(e.sent) > off
        ? [ownDay(e.appointment.at)]
        : []
    )
  }
  /** Whether I said it is done after what was booked of it was sent. */
  const isDoneSince = (id: string): boolean => {
    const [answer, booking] = [answers.get(id), bookingOf(id)]
    return (
      answer?.answer === "done" &&
      (booking === null || Date.parse(answer.at) > Date.parse(booking.sent))
    )
  }
  /** Whether they called it off since I last said anything of it. */
  const isCalledOff = (id: string): boolean => {
    const [answer, booking] = [answers.get(id), bookingOf(id)]
    return (
      booking?.says === "cancelled" &&
      (answer === undefined || Date.parse(booking.sent) > Date.parse(answer.at))
    )
  }

  /** Whether something of a step is ahead: booked, set by its own deck, or the day I said I go. */
  const isAhead = (id: string): boolean => {
    const deck = decks.get(id)
    const isSet = (deck === undefined ? "" : (setIn(deck) ?? "")) >= today
    if (isSet && bookingOf(id)?.says !== "cancelled") return true
    const mine = answers.get(id)
    if (
      mine?.answer === "scheduled" &&
      (mine.on ?? "") >= today &&
      !isCalledOff(id)
    )
      return true
    const day = bookedDay(id)
    if (day === null && !isDoneSince(id)) return true
    return (day ?? "") >= today || bookedDaysOf(id).some((d) => d >= today)
  }

  /** Whether an ask is over by what was said of it alone, with nothing of it ahead. */
  const isSettled = (id: string): boolean => {
    const answer = answers.get(id) ?? null
    const state = stepState(answer, settled.get(id) ?? null)
    if (state.state === "declined") return true
    const deck = decks.get(id)
    const named = deck === undefined ? [] : daysOf(deck)
    if (state.state === "lapsed") {
      // One that never had a deck has only the day it lapsed by. One whose
      // deck isn't here (archived, or not fetched) may name a later day.
      const said = settled.get(id)
      const hadDeck = held.some((name) => isBriefFileFor(name, id))
      return isPast(
        deck === undefined && !hadDeck && said?.schema === STEP_SCHEMA
          ? [said.due]
          : named
      )
    }
    if (offers.has(id) || isAhead(id)) return false
    if (isCalledOff(id)) return true
    // Its files are only in its email, so it stays till its day has passed.
    const hasFiles =
      deck !== undefined && (requestOf(deck)?.attachments.length ?? 0) > 0
    if (hasFiles && named.some((day) => day >= today)) return false
    switch (state.state) {
      case "owed": {
        return false
      }
      case "scheduled": {
        const booked = bookedDay(id)
        const set = [state.on, booked ?? null].filter((day) => day !== null)
        // One only I planned needs its deck: they may have named a later day.
        return (
          isPast([...set, ...named]) &&
          (typeof booked === "string" || deck !== undefined)
        )
      }
      case "done": {
        // A call or an interview may have named a day no deck kept.
        return (
          deck !== undefined ||
          !isMeeting(id) ||
          (settled.has(id) && bookedDay(id) !== null)
        )
      }
      case "cancelled": {
        return true
      }
      default: {
        return assertNever(state)
      }
    }
  }
  const sentAt = new Map(
    mail.flatMap((e) =>
      "outcome" in e ? [[e.id, Date.parse(e.sent)] as const] : []
    )
  )
  /**
   * Every ask that took the place of `id`, at once or through another, each
   * sent after it. One I took back is none, but what took its place is.
   */
  const laterThan = (id: string): ReadonlyArray<string> => {
    const next = [...decks].flatMap(([later, deck]) => {
      const isOneJob =
        jobOf(id) === null ||
        jobOf(later) === null ||
        jobOf(id) === jobOf(later)
      return requestOf(deck)?.replaces === id &&
        isOneJob &&
        (sentAt.get(later) ?? 0) > (sentAt.get(id) ?? 0)
        ? [later]
        : []
    })
    return [...new Set([...next, ...next.flatMap(laterThan)])].filter(
      (later) => !withdrawn.has(later)
    )
  }
  /**
   * Whether the ask that took the place of `id` leaves nothing behind in its
   * email: one of the same job that says how to answer, with a page of its
   * own where the earlier had one, and no file in the earlier's email.
   */
  const isWhole = (id: string, later: string): boolean => {
    const [was, now] = [decks.get(id), decks.get(later)].map((deck) =>
      deck === undefined ? null : requestOf(deck)
    )
    return (
      jobOf(id) !== null &&
      jobOf(id) === jobOf(later) &&
      was?.attachments.length === 0 &&
      now !== null &&
      now !== undefined &&
      (now.page !== null || (was.page === null && now.reply !== null))
    )
  }

  /**
   * Whether the application an ask is of ended after it (C3092): turned down
   * since, as kept for that very application, the only sending of that job,
   * with nothing of it since: no ask, news that it goes on, booking or answer
   * of mine that I go, a done before its day among them.
   */
  const hasEnded = (id: string): boolean => {
    const ask = outcomes.find((o) => o.id === id)
    if (ask === undefined || offers.has(id)) return false
    // A settlement carries no time, so its day may have come after.
    if (bookingOf(id) === null && (bookedDay(id) ?? "") >= today) return false
    const { fingerprint } = ask
    const isOurs = (e: { readonly fingerprint: string }): boolean =>
      e.fingerprint === fingerprint
    const rejections: ReadonlyArray<Came> = [
      ...outcomes.filter((o) => isOurs(o) && o.outcome === "rejected"),
      ...byHand
        .filter((o) => isOurs(o) && o.event === "rejected")
        .map(({ on }) => ({ on })),
    ]
    const isEndedAfter = (came: Came): boolean =>
      rejections.some((r) => isAfter(r, came))
    const at = (instant: string): Came => ({
      on: laDay(new Date(instant)),
      sent: instant,
    })
    const ours = new Set(outcomes.filter(isOurs).map((o) => o.id))
    const sendings = [
      picks.filter(isOurs),
      mail.filter((e) => e.schema === "some-ui.job-application/1" && isOurs(e)),
    ]
    const signs: ReadonlyArray<Came> = [
      ...outcomes.filter(
        (o) => isOurs(o) && isAsk(o.outcome) && !isSettled(o.id)
      ),
      ...byHand
        .filter((o) => isOurs(o) && isAsk(o.event))
        .map(({ on }) => ({ on })),
      ...mail.flatMap((e): ReadonlyArray<Came> =>
        e.schema === "some-ui.job-going-on/1" && isOurs(e)
          ? [e]
          : e.schema === BOOKING_SCHEMA &&
              e.says === "booked" &&
              ours.has(e.outcomeId)
            ? [at(e.sent)]
            : []
      ),
      ...[...answers.values()]
        .filter(
          (a) =>
            ours.has(a.outcomeId) &&
            (a.answer === "scheduled" ||
              a.answer === "go" ||
              (a.answer === "done" && isAhead(a.outcomeId)))
        )
        .map((a) => at(a.at)),
    ]
    const isSentAgain =
      sendings.some((of) => of.length > 1) ||
      picks.some((p) => isOurs(p) && p.day >= ask.on) ||
      mail.some(
        (e) =>
          e.schema === "some-ui.job-application/1" &&
          isOurs(e) &&
          !isAfter(ask, e)
      )
    return isEndedAfter(ask) && signs.every(isEndedAfter) && !isSentAgain
  }

  const isAskOver = (id: string): boolean => {
    if (answers.get(id)?.answer === "no-go") return true
    // Any of them may still need what only this one's email holds. Each was
    // sent after the one it took the place of, so this ends.
    const isLeft = laterThan(id).every(
      (later) => isWhole(id, later) || isAskOver(later)
    )
    if (!isLeft) return false
    const isMovedOn = replaced.has(id) && !offers.has(id) && !isAhead(id)
    return isSettled(id) || isMovedOn || hasEnded(id)
  }
  return (e) => {
    if (e.schema !== BOOKING_SCHEMA) return isAskOver(e.id)
    // One of a request I said was read wrong is kept with it.
    if (withdrawn.has(e.outcomeId)) return false
    return (
      e.says === "cancelled" ||
      !isAhead(e.outcomeId) ||
      answers.get(e.outcomeId)?.answer === "no-go" ||
      hasEnded(e.outcomeId)
    )
  }
}
