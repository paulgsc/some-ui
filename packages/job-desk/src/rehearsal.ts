import { dayAhead } from "@some-ui/core-utils"

import type { JobBrief } from "./brief"
import { replacedIn, standingBriefs, stepOf } from "./brief"
import type { Owed } from "./brief-owed"
import { waitingOf } from "./brief-owed"
import { standingAnswers } from "./next-step"
import type { NextStepKind } from "./request"
import { answerOn, setDayOf } from "./set-day"
import { movedOn, settledIn, stepState } from "./step"
import type { StepWorkInput } from "./step-work"
import { byDay, capped, endedIn, asksIn, withdrawnIn } from "./step-work"

/**
 * Which real steps are owed a mock session ahead of their day (#3844), decided
 * by code as `stepWork` decides what the mail pass settles. The owner,
 * 2026-12-11: "when there's an actual real live pending interview ... let's
 * actually create a mock phone screen interview sessions specifically for
 * that company."
 *
 * Jobs' member of "a practice written ahead of an owed task's day": only
 * the kinds of step said aloud to someone are rehearsed. One session per
 * step, forever: a day moved later doesn't write another, so none is ever
 * rewritten (never lose the record).
 */

/** The step kinds a mock session rehearses: said aloud to someone. */
export const REHEARSED_KINDS = [
  "phone-screen",
  "interview",
  "assessment",
] as const satisfies ReadonlyArray<NextStepKind>
export type RehearsedKind = (typeof REHEARSED_KINDS)[number]

const isRehearsed = (kind: NextStepKind): kind is RehearsedKind =>
  REHEARSED_KINDS.some((k) => k === kind)

/** Policy (C771): the most sessions one run writes, so a backlog clears over a few days. */
export const MAX_REHEARSALS_PER_RUN = 2

export type Rehearsal = Pick<Owed, "outcomeId" | "fingerprint"> & {
  readonly kind: RehearsedKind
  /** The step's own day: the day I scheduled it for, else the day its deck names. */
  readonly on: string
  /** The step's deck, for its company, role and points. */
  readonly deck: JobBrief
}

export function rehearsalsOwed(
  input: Omit<StepWorkInput, "picks"> & {
    /** The outcome ids whose step already has a session. */
    readonly rehearsed: ReadonlySet<string>
  }
): {
  readonly owed: ReadonlyArray<Rehearsal>
  readonly later: number
} {
  const withdrawn = withdrawnIn(input)
  const given = input.recorded.flatMap((d) => d.nextSteps)
  const answers = standingAnswers(given)
  const settled = settledIn(input.mail)
  const decks = standingBriefs(input.briefs)
  const steps = waitingOf(input)
  const ended = endedIn(input, withdrawn)
  const asks = asksIn(input.mail)
  const replaced = movedOn(
    replacedIn(decks, asks, withdrawn),
    asks,
    answers,
    input.mail
  )
  const all = steps
    .filter(
      (w) =>
        !input.rehearsed.has(w.outcomeId) &&
        !ended(w) &&
        !replaced.has(w.outcomeId)
    )
    .flatMap((w): ReadonlyArray<Rehearsal> => {
      const deck = decks.get(w.outcomeId)
      if (deck === undefined) return []
      const { kind, on: named } = stepOf(deck)
      if (!isRehearsed(kind)) return []
      const mine = answers.get(w.outcomeId)
      const day = setDayOf({ ...w, deck, mail: input.mail, answers: given })
      const on = dayAhead(
        stepState(
          mine === undefined ? null : answerOn(mine, day, input.today),
          settled.get(w.outcomeId) ?? null
        ),
        // The day the step is for, never the day to answer by, nor
        // `dueDay`'s guess for a step that names none: a session's day is
        // said as the step's own.
        named
      )
      return on === null || on < input.today
        ? []
        : [
            {
              outcomeId: w.outcomeId,
              fingerprint: w.fingerprint,
              kind,
              on,
              deck,
            },
          ]
    })
    // The nearest day first: it is the one practice helps soonest.
    .sort(byDay((r) => r.on))
  const { first, later } = capped(all, MAX_REHEARSALS_PER_RUN)
  return { owed: first, later }
}
