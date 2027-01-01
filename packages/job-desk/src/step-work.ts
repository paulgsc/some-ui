import { addDays, signalMay } from "@some-ui/core-utils"

import type { Applications } from "./applications"
import { BOOKING_SCHEMA } from "./booking"
import type { AskSent, JobBrief } from "./brief"
import { replacedIn, standingBriefs, stepOf } from "./brief"
import type { Owed, OwedInput } from "./brief-owed"
import { waitingOf } from "./brief-owed"
import type { MailEvent } from "./mail"
import { standingAnswers } from "./next-step"
import { overIn } from "./over"
import type { NextStepKind } from "./request"
import { answerOn, setDayOf } from "./set-day"
import {
  dueDay,
  laDay,
  movedOn,
  settledIn,
  STEP_SCHEMA,
  stepState,
} from "./step"
import { trashable } from "./trash"
import { WAITING_OUTCOMES } from "./waiting"

/**
 * What the mail pass does about the steps I answered or left (MAIL.md steps
 * 4 and 9, JOBMAIL-ACT), decided by code so the model only reads
 * mail (as `owed` decides the decks).
 *
 * - `trash`: the `mail-<message id>` of each message whose asks and bookings
 *   are all over (`./over`, TM3), while nothing else kept of it holds it
 *   (`./trash`, TM1). A reply I took back (`withdrawals`) is left alone.
 * - `due`: each step with a deck that I neither answered nor the pass
 *   settled, of an application nothing ended since (`endedIn`), whose day
 *   (`dueDay`) is before `today`, oldest first, at most `MAX_DUE_PER_RUN`;
 *   `later` counts the rest.
 * - `booked`: each step with a deck, not ended, declined or lapsed, nor
 *   done with a later ask of its application come since (or a confirmation
 *   of the later one could be for either), until
 *   `BOOKED_DAYS` after its day (or the later day it is set for): a message
 *   confirming or reminding of its booking is evidence for it, never a
 *   reply that waits (#3843). `settle` says whether the pass writes that
 *   evidence (`signalMay`: owed, or scheduled by me, and not settled by
 *   mail yet); otherwise the message is only left. A reply with no deck yet
 *   (one `owed` put off) is not here, so its confirmation can still read as
 *   a reply: the honest limit until its deck comes.
 * - `appointments`: what `booked` is once the pass writes the exact request
 *   (#4555, gate 2): every step, its deck written or not, a message may still book, move,
 *   call off or show done, so a lapsed one too, and for as long as an ask
 *   that names no day stays open. Each message's own booking is written, however
 *   many came before it (C3086); `done` says whether one that shows the step
 *   done settles it: a call or an interview from the day it is set for, else
 *   due; anything else, or one with neither day, any day.
 *
 * A step a later ask took the place of (`movedOn`) is in none of the last
 * three: that ask is where it stands now.
 */

/** Policy: the most steps one run looks for in mail, so a backlog clears over a few days. */
export const MAX_DUE_PER_RUN = 10

/** Policy (C771): how long after its day a step's confirmations are still looked for. */
const BOOKED_DAYS = 14

export type Due = Pick<Owed, "outcomeId" | "fingerprint" | "company"> & {
  readonly kind: NextStepKind
  /**
   * The day it fell due. Of an `Appointed`, the day it is set for, else due,
   * else today, so a settlement of it always has one.
   */
  readonly due: string
  /** The reply's sent instant: the pass searches mail after it. */
  readonly sent: string
}

/** A step a confirmation could be for, by its reply, oldest first. */
export type Booked = Due & {
  /** Whether a confirmation found is written as its settlement. */
  readonly settle: boolean
}

/** A step a message may say something of the appointment of, oldest first. */
export type Appointed = Omit<Due, "kind"> & {
  /** What kind of step it is; null while it has no deck to say. */
  readonly kind: NextStepKind | null
  /** Whether a message showing it done is written as its settlement. */
  readonly done: boolean
}

export type StepWorkInput = OwedInput & {
  /** The `brief` folder's decks, each under its name. */
  readonly briefs: ReadonlyArray<{
    readonly name: string
    readonly file: JobBrief
  }>
  /** Today in America/Los_Angeles. */
  readonly today: string
  /** The picks I took (`applicationsOf`), each a sending of its job. */
  readonly picks: Applications["picks"]
  /** The suggested jobs the daily run is done with (`suggestionsDone`); none when left out. */
  readonly settled?: ReadonlySet<string>
}

/**
 * Whether a rejection recorded on the phone ended a step, as the
 * phone's course reads it (`openAsks`). Such a step is never settled, nor rehearsed. A
 * rejection read from mail is `waitingOf`'s. A phone outcome carries a day
 * and no time, so one the same day counts as later: the pass leaves alone
 * what it can't order.
 */
export function endedIn(
  input: Pick<OwedInput, "recorded">,
  withdrawn: ReadonlySet<string>
): (w: Owed) => boolean {
  return (w) =>
    input.recorded.some((d) =>
      d.outcomes.some(
        (o) =>
          o.fingerprint === w.fingerprint &&
          o.event === "rejected" &&
          o.on >= w.on &&
          !withdrawn.has(o.id)
      )
    )
}

/**
 * Whether the application of a step asked something later, by mail or as I
 * recorded it on the phone. One recorded for the same day may be the same
 * message, so it doesn't count.
 */
const askedSince =
  (
    input: Pick<OwedInput, "recorded">,
    steps: ReadonlyArray<Owed>,
    withdrawn: ReadonlySet<string>
  ) =>
  (w: Owed): boolean =>
    w.fingerprint !== null &&
    (steps.some(
      (o) =>
        o.fingerprint === w.fingerprint &&
        Date.parse(o.sent) > Date.parse(w.sent)
    ) ||
      input.recorded.some((d) =>
        d.outcomes.some(
          (o) =>
            o.fingerprint === w.fingerprint &&
            WAITING_OUTCOMES.some((ask) => ask === o.event) &&
            o.on > w.on &&
            !withdrawn.has(o.id)
        )
      ))

/** Oldest day first, then by outcome id, as each run of the pass takes them. */
export const byDay =
  <T extends { readonly outcomeId: string }>(day: (t: T) => string) =>
  (a: T, b: T): number =>
    day(a) === day(b)
      ? a.outcomeId < b.outcomeId
        ? -1
        : 1
      : day(a) < day(b)
        ? -1
        : 1

/** The first `most` of `all`, and how many wait for a later run. */
export const capped = <T>(
  all: ReadonlyArray<T>,
  most: number
): { readonly first: ReadonlyArray<T>; readonly later: number } => ({
  first: all.slice(0, most),
  later: Math.max(0, all.length - most),
})

/** Each reply that may ask something, as it was sent, by its id. */
export const asksIn = (
  mail: ReadonlyArray<MailEvent>
): ReadonlyMap<string, AskSent> =>
  new Map(
    mail.flatMap((e): ReadonlyArray<[string, AskSent]> =>
      e.schema === "some-ui.job-outcome/1"
        ? [[e.id, { sent: e.sent, fingerprint: e.fingerprint }]]
        : e.schema === "some-ui.job-waiting/1"
          ? [[e.id, { sent: e.sent, fingerprint: null }]]
          : []
    )
  )

/** The replies taken back on the phone, by their outcome id. */
export const withdrawnIn = (
  input: Pick<OwedInput, "recorded">
): ReadonlySet<string> =>
  new Set(input.recorded.flatMap((d) => d.withdrawals.map((w) => w.outcome)))

export function stepWork(input: StepWorkInput): {
  readonly trash: ReadonlyArray<string>
  readonly due: ReadonlyArray<Due>
  readonly later: number
  readonly booked: ReadonlyArray<Booked>
  readonly appointments: ReadonlyArray<Appointed>
} {
  const withdrawn = withdrawnIn(input)
  const given = input.recorded.flatMap((d) => d.nextSteps)
  const answers = standingAnswers(given)
  const settled = settledIn(input.mail)
  const decks = standingBriefs(input.briefs)
  const steps = waitingOf(input)
  const ended = endedIn(input, withdrawn)
  const askedLater = askedSince(input, steps, withdrawn)
  const asks = asksIn(input.mail)
  const replaced = movedOn(
    replacedIn(decks, asks, withdrawn),
    asks,
    answers,
    input.mail
  )
  const { over: trash } = trashable(input, withdrawn, {
    settled: input.settled,
    isOver: overIn({ ...input, decks, answers, replaced, withdrawn }),
  })
  // One settlement a step (`stepFileName`): with one kept, none is written.
  const settlements = new Set(
    input.mail.flatMap((e) => (e.schema === STEP_SCHEMA ? [e.outcomeId] : []))
  )
  const from = addDays(input.today, -BOOKED_DAYS)
  // What the signal may still say of each step that nothing
  // ended: a verdict past its day (`due`), a booking any day (`booked`).
  const open = steps.flatMap((w) => {
    const deck = decks.get(w.outcomeId)
    if (ended(w) || replaced.has(w.outcomeId)) return []
    // One whose deck is still to come has no day of its own yet.
    const due = deck === undefined ? null : dueDay(deck)
    const mine = answers.get(w.outcomeId)
    const setFor = setDayOf({ ...w, deck, mail: input.mail, answers: given })
    const answer =
      mine === undefined ? undefined : answerOn(mine, setFor, input.today)
    const said = settled.get(w.outcomeId)
    const state = stepState(answer ?? null, said ?? null)
    /** The day it is set for, else due. */
    const day = (state.state === "scheduled" ? state.on : null) ?? due
    const may = signalMay(
      state,
      settled.has(w.outcomeId),
      due !== null && due < input.today
    )
    const kind = deck === undefined ? null : stepOf(deck).kind
    const step = {
      outcomeId: w.outcomeId,
      fingerprint: w.fingerprint,
      company: w.company,
      sent: w.sent,
    }
    const last = due !== null && day !== null && day > due ? day : due
    const over =
      state.state === "declined" || (state.state === "done" && askedLater(w))
    // A test or a form is done when I hand it in, whatever its day.
    const isMeeting =
      (kind ?? w.outcome) === "interview" || kind === "phone-screen"
    const mayBeDone = signalMay(
      state,
      settlements.has(w.outcomeId),
      !isMeeting || day === null || day <= input.today
    ).includes("done")
    // The last day anything was said of it, or is to come.
    const heard = [
      ...(due === null ? [] : [due]),
      ...(day === null ? [] : [day]),
      ...(said?.schema === BOOKING_SCHEMA ? [laDay(new Date(said.sent))] : []),
      ...(state.state === "done" && answer !== undefined
        ? [laDay(new Date(answer.at))]
        : []),
    ].sort()
    const isOpenEnded =
      day === null && (state.state === "owed" || state.state === "scheduled")
    return [
      {
        step,
        kind,
        due,
        may,
        last,
        over,
        state: state.state,
        appointed: { ...step, kind, due: day ?? input.today, done: mayBeDone },
        isLive: isOpenEnded || (heard.at(-1) ?? "") >= from,
      },
    ]
  })
  const all = open
    .flatMap(({ step, kind, due, may }): ReadonlyArray<Due> =>
      due !== null && kind !== null && may.includes("lapsed")
        ? [{ ...step, kind, due }]
        : []
    )
    .sort(byDay((d) => d.due))
  const booked = open.flatMap(
    ({ step, kind, due, may, last, over, state }): ReadonlyArray<Booked> =>
      // Until the pass writes bookings, one after a step lapsed is news, read
      // as a reply that waits.
      over ||
      due === null ||
      kind === null ||
      (last ?? due) < from ||
      state === "lapsed"
        ? []
        : [{ ...step, kind, due, settle: may.includes("scheduled") }]
  )
  const appointments = open.flatMap(
    ({ appointed, over, isLive }): ReadonlyArray<Appointed> =>
      over || !isLive ? [] : [appointed]
  )
  const { first, later } = capped(all, MAX_DUE_PER_RUN)
  return { trash, due: first, later, booked, appointments }
}
