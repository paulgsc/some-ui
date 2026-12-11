import { addDays, signalMay } from "@some-ui/core-utils"

import type { JobBrief, NextStepKind } from "./brief"
import { standingBriefs, stepOf } from "./brief"
import type { Owed, OwedInput } from "./brief-owed"
import { waitingOf } from "./brief-owed"
import { standingAnswers } from "./next-step"
import type { JobStep } from "./step"
import { dueDay, stepState } from "./step"

/**
 * What the mail pass does about the steps I answered or left (MAIL.md steps
 * 4 and 9, JOBMAIL-ACT), decided by code so the model only reads
 * mail (as `owed` decides the decks).
 *
 * - `trash`: each reply I let pass on the phone (`no-go` standing), by its
 *   `mail-<message id>`. The owner, 2026-12-10: "I don't feel comfortable,
 *   so actually you can go ahead and trash the email." My answer is what
 *   makes the pass sure, so it trashes nothing else; a reply I took back
 *   (`withdrawals`) is left alone.
 * - `due`: each step with a deck that I neither answered nor the pass
 *   settled, and no later reply or outcome of its application replaced,
 *   whose day (`dueDay`) is before `today`, oldest first, at most
 *   `MAX_DUE_PER_RUN`; `later` counts the rest.
 * - `booked`: each step with a deck, not replaced, declined or lapsed, until
 *   `BOOKED_DAYS` after its day (or the later day it is set for): a message
 *   confirming or reminding of its booking is evidence for it, never a
 *   reply that waits (#3843). `settle` says whether the pass writes that
 *   evidence (`signalMay`: owed, or scheduled by me, and not settled by
 *   mail yet); otherwise the message is only left. A reply with no deck yet
 *   (one `owed` put off) is not here, so its confirmation can still read as
 *   a reply: the honest limit until its deck comes.
 */

/** Policy: the most steps one run looks for in mail, so a backlog clears over a few days. */
export const MAX_DUE_PER_RUN = 10

/** Policy (C771): how long after its day a step's confirmations are still looked for. */
const BOOKED_DAYS = 14

export type Due = Pick<Owed, "outcomeId" | "fingerprint" | "company"> & {
  readonly kind: NextStepKind
  /** The day it fell due. */
  readonly due: string
  /** The reply's sent instant: the pass searches mail after it. */
  readonly sent: string
}

/** A step a confirmation could be for, by its reply, oldest first. */
export type Booked = Due & {
  /** Whether a confirmation found is written as its settlement. */
  readonly settle: boolean
}

export type StepWorkInput = OwedInput & {
  /** The `brief` folder's decks, each under its name. */
  readonly briefs: ReadonlyArray<{
    readonly name: string
    readonly file: JobBrief
  }>
  /** Today in America/Los_Angeles. */
  readonly today: string
}

/**
 * Whether a step was replaced: a later reply, or an outcome recorded on the
 * phone that moves the application on (anything but a viewed), as the
 * phone's course reads it (`courseOf`). Such a step is never settled, nor
 * rehearsed. A phone outcome carries a day and no time, so one the same day
 * counts as later: the pass leaves alone what it can't order.
 */
export function replacedIn(
  input: Pick<OwedInput, "decisions">,
  steps: ReadonlyArray<Owed>,
  withdrawn: ReadonlySet<string>
): (w: Owed) => boolean {
  return (w) =>
    w.fingerprint !== null &&
    (steps.some(
      (o) =>
        o.fingerprint === w.fingerprint &&
        o.outcomeId !== w.outcomeId &&
        Date.parse(o.sent) > Date.parse(w.sent)
    ) ||
      input.decisions.some((d) =>
        d.outcomes.some(
          (o) =>
            o.fingerprint === w.fingerprint &&
            o.event !== "viewed" &&
            o.on >= w.on &&
            !withdrawn.has(o.id)
        )
      ))
}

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

/** The replies taken back on the phone, by their outcome id. */
export const withdrawnIn = (
  input: Pick<OwedInput, "decisions">
): ReadonlySet<string> =>
  new Set(input.decisions.flatMap((d) => d.withdrawals.map((w) => w.outcome)))

export function stepWork(input: StepWorkInput): {
  readonly trash: ReadonlyArray<string>
  readonly due: ReadonlyArray<Due>
  readonly later: number
  readonly booked: ReadonlyArray<Booked>
} {
  const withdrawn = withdrawnIn(input)
  const answers = standingAnswers(input.decisions.flatMap((d) => d.nextSteps))
  const asked = new Set(
    input.mail.flatMap((e) =>
      e.schema === "some-ui.job-outcome/1" ||
      e.schema === "some-ui.job-waiting/1"
        ? [e.id]
        : []
    )
  )
  const trash = [...answers.values()]
    .filter(
      (a) =>
        a.answer === "no-go" &&
        asked.has(a.outcomeId) &&
        !withdrawn.has(a.outcomeId)
    )
    .map((a) => a.outcomeId)
    .sort()
  // The first settlement of a step stands, as home keeps it.
  const settled = new Map<string, JobStep>()
  for (const e of input.mail) {
    if (e.schema === "some-ui.job-step/1" && !settled.has(e.outcomeId))
      settled.set(e.outcomeId, e)
  }
  const decks = standingBriefs(input.briefs)
  const steps = waitingOf(input)
  const replaced = replacedIn(input, steps, withdrawn)
  // What the signal may still say of each step with a deck that nothing
  // replaced: a verdict past its day (`due`), a booking any day (`booked`).
  const open = steps.flatMap((w) => {
    const deck = decks.get(w.outcomeId)
    if (deck === undefined || replaced(w)) return []
    const due = dueDay(deck)
    const state = stepState(
      answers.get(w.outcomeId) ?? null,
      settled.get(w.outcomeId) ?? null
    )
    const may = signalMay(state, settled.has(w.outcomeId), due < input.today)
    const step: Due = {
      outcomeId: w.outcomeId,
      fingerprint: w.fingerprint,
      company: w.company,
      kind: stepOf(deck).kind,
      due,
      sent: w.sent,
    }
    const last =
      state.state === "scheduled" && state.on !== null && state.on > due
        ? state.on
        : due
    return [{ step, state: state.state, may, last }]
  })
  const all = open
    .flatMap(({ step, may }) => (may.includes("lapsed") ? [step] : []))
    .sort(byDay((d) => d.due))
  const since = addDays(input.today, -BOOKED_DAYS)
  const booked = open.flatMap(
    ({ step, state, may, last }): ReadonlyArray<Booked> =>
      // A booking after a step lapsed is news, read as a reply that waits.
      state === "declined" || state === "lapsed" || last < since
        ? []
        : [{ ...step, settle: may.includes("scheduled") }]
  )
  const { first, later } = capped(all, MAX_DUE_PER_RUN)
  return { trash, due: first, later, booked }
}
