import type { StepAnswer } from "./applications"
import { BOOKING_SCHEMA } from "./booking"
import type { JobBrief } from "./brief"
import { requestOf, stepOf } from "./brief"
import type { MailEvent } from "./mail"
import { laDay, STEP_SCHEMA } from "./step"
import { ownDay } from "./when"

/** What tells the day a step is set for: everything kept of it, in any order. */
export type SetDayInput = {
  /** The outcome or reply whose step it is. */
  readonly outcomeId: string
  /** What it asked, and when it was sent. */
  readonly outcome: string
  readonly sent: string
  /** Its standing deck, when it has one. */
  readonly deck: JobBrief | undefined
  readonly mail: ReadonlyArray<MailEvent>
  /** Every answer I gave, not only the one that stands. */
  readonly answers: ReadonlyArray<StepAnswer>
}

/** One word of the day: theirs, null where they took it away, or a day I gave. */
type Word = {
  readonly at: number
  readonly id: string
  readonly day: string | null
  readonly isMine: boolean
}

/**
 * The day a step is set for, by the newest word of it: the email that asked,
 * each booking, move or call-off in my mail, and each other day I gave. Null
 * when none says one, when the newest called it off, and once my mail showed
 * the step done. A day of my own for a test or a form is only when I plan to
 * do it, so it sets none. The one day a deck before the exact request names
 * may be a call's own, so there it is taken for it.
 */
export function setDayOf({
  outcomeId,
  outcome,
  sent,
  deck,
  mail,
  answers,
}: SetDayInput): string | null {
  const own = mail.flatMap((e) =>
    (e.schema === BOOKING_SCHEMA || e.schema === STEP_SCHEMA) &&
    e.outcomeId === outcomeId
      ? [e]
      : []
  )
  if (own.some((e) => e.schema === STEP_SCHEMA && e.settled === "done"))
    return null
  const kind = deck === undefined ? null : stepOf(deck).kind
  const isMeeting =
    (kind ?? outcome) === "interview" ||
    kind === "phone-screen" ||
    // A way to meet tells only where no deck says what it is.
    ((kind === null || kind === "reply" || kind === "form") &&
      own.some(
        (e) =>
          e.schema === BOOKING_SCHEMA &&
          e.says === "booked" &&
          (e.appointment.mode !== null || e.appointment.join !== null)
      ))
  const request = deck === undefined ? null : requestOf(deck)
  const asked =
    request === null
      ? deck !== undefined && isMeeting
        ? stepOf(deck).on
        : null
      : request.happens?.is === "set"
        ? ownDay(request.happens.at)
        : null
  const word = (at: string, id: string, day: string | null): Word => ({
    at: Date.parse(at),
    id,
    day,
    isMine: false,
  })
  const words: ReadonlyArray<Word> = [
    ...(asked === null ? [] : [word(sent, "", asked)]),
    ...own.flatMap((e): ReadonlyArray<Word> => {
      if (e.schema === STEP_SCHEMA)
        // It carries no time of its own, so any dated word stands over it.
        return e.settled === "scheduled" && e.on !== undefined
          ? [word(sent, e.id, e.on)]
          : []
      if (e.says === "cancelled") return [word(e.sent, e.id, null)]
      const { at } = e.appointment
      return at === null ? [] : [word(e.sent, e.id, ownDay(at))]
    }),
    ...answers.flatMap((a): ReadonlyArray<Word> =>
      a.outcomeId === outcomeId &&
      a.answer === "scheduled" &&
      typeof a.on === "string"
        ? [{ at: Date.parse(a.at), id: a.id, day: a.on, isMine: true }]
        : []
    ),
  ]
  const { theirs, mine } = [...words]
    .sort(
      // Two emails of one second stand as `standingBooking` has them.
      (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)
    )
    .reduce<{ readonly theirs: string | null; readonly mine: string | null }>(
      // Their newer word stands over mine.
      (held, { day, isMine }) =>
        isMine ? { ...held, mine: day } : { theirs: day, mine: null },
      { theirs: null, mine: null }
    )
  if (mine === null || mine === theirs) return theirs
  return isMeeting ? mine : null
}

/**
 * My answer as it reads on `today`: a done I gave before the day the step is
 * set for (`setDayOf`) means that I dealt with the email, not that the day
 * went by, so until it has the step is scheduled for it. Any other answer,
 * and a done on its day or after, reads as given. The record keeps what I
 * said.
 *
 * JT9 (promise, Change-Kind: defect, #4718):
 * - Claim: a step set for a day that hasn't passed never leaves Coming up for
 *   a done I gave before that day; one with no day set, done on its day or
 *   after, or that a later request took the place of, is done at once.
 * - Family: who said the day (the email that asked, my mail's booking or its
 *   move, me, whether or not I say theirs, none, one called off), in every
 *   order with my done; the day before, on or after the done's own and today,
 *   in Los Angeles; the kind of step; its deck (none, one before the exact
 *   request, the exact request); what took its place; and my mail showing it
 *   done.
 * - Tolerance: one I did sooner than its day, whose new day I didn't say,
 *   stays until the day has passed. One I said is done before its deck came,
 *   with nothing booked, has no day kept: an answered request is owed no deck.
 *   One that took another's place and names no day has none: the old one is
 *   off. The mail check knows a day only I gave until my done reaches home's
 *   index, which keeps just the newest answer. A deck before the exact request
 *   doesn't tell a day to answer by from the call's own, so either is waited
 *   for.
 * - Proof: `__tests__/set-day.test.ts`; the phone's
 *   `apps/www/src/lib/jobs/__tests__/briefs.test.ts`, "JT9".
 */
export function answerOn<T extends StepAnswer>(
  answer: T,
  day: string | null,
  today: string
):
  | T
  | {
      id: string
      outcomeId: string
      at: string
      answer: "scheduled"
      on: string
    } {
  if (
    answer.answer !== "done" ||
    day === null ||
    day < today ||
    day <= laDay(new Date(answer.at))
  )
    return answer
  const { id, outcomeId, at } = answer
  return { id, outcomeId, at, answer: "scheduled", on: day }
}
