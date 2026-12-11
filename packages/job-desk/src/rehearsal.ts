import { dayAhead } from "@some-ui/core-utils"

import type { JobBrief, NextStepKind } from "./brief"
import { standingBriefs, stepOf } from "./brief"
import type { Owed } from "./brief-owed"
import { waitingOf } from "./brief-owed"
import { standingAnswers } from "./next-step"
import { dueDay, stepState } from "./step"
import type { StepWorkInput } from "./step-work"
import { replacedIn, withdrawnIn } from "./step-work"

/**
 * Which real steps are owed a mock session ahead of their day (#3844), decided
 * by code as `stepWork` decides what the mail pass settles. The owner,
 * 2026-12-11: "when there's an actual real live pending interview ... let's
 * actually create a mock phone screen interview sessions specifically for
 * that company."
 *
 * Jobs' member of "a practice written ahead of an owed task's day": the
 * kinds of step said aloud to someone (`REHEARSED_KINDS`) are rehearsed, the
 * rest (a form, an offer, a reply) are not. A step is owed one while it is
 * still ahead of me (`dayAhead`: owed, or scheduled), its day is today or
 * later, no later reply or phone outcome replaced it, and no session for it is
 * held yet. One session per step, forever: a day moved later doesn't write
 * another, so none is ever rewritten (never lose the record).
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
  /** The step's day: when it is scheduled, else when it is due. */
  readonly on: string
  /** The step's deck, for its company, role and points. */
  readonly deck: JobBrief
}

export function rehearsalsOwed(
  input: StepWorkInput & {
    /** The outcome ids whose step already has a session. */
    readonly rehearsed: ReadonlySet<string>
  }
): {
  readonly owed: ReadonlyArray<Rehearsal>
  readonly later: number
} {
  const withdrawn = withdrawnIn(input)
  const answers = standingAnswers(input.decisions.flatMap((d) => d.nextSteps))
  const settled = new Map(
    input.mail.flatMap((e) =>
      e.schema === "some-ui.job-step/1" ? [[e.outcomeId, e] as const] : []
    )
  )
  const decks = standingBriefs(input.briefs)
  const steps = waitingOf(input)
  const replaced = replacedIn(input, steps, withdrawn)
  const all = steps
    .filter((w) => !input.rehearsed.has(w.outcomeId) && !replaced(w))
    .flatMap((w): ReadonlyArray<Rehearsal> => {
      const deck = decks.get(w.outcomeId)
      if (deck === undefined) return []
      const { kind } = stepOf(deck)
      if (!isRehearsed(kind)) return []
      const on = dayAhead(
        stepState(
          answers.get(w.outcomeId) ?? null,
          settled.get(w.outcomeId) ?? null
        ),
        dueDay(deck)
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
    .sort((a, b) =>
      a.on === b.on
        ? a.outcomeId < b.outcomeId
          ? -1
          : 1
        : a.on < b.on
          ? -1
          : 1
    )
  return {
    owed: all.slice(0, MAX_REHEARSALS_PER_RUN),
    later: Math.max(0, all.length - MAX_REHEARSALS_PER_RUN),
  }
}
