/**
 * When a focus said on the week is folded in (RR34, #4056; C2562), and the
 * ask the routine reads for it (C2561). A focus is a take that goes home as
 * soon as it is said (`lib/week-play/said-takes`, `<week>:FOCUS:<at>`); its
 * cadence says when the routine folds it into the week:
 *
 * - **in6h:** six hours after Fold it in.
 * - **tomorrow:** the next day at 06:00 on the owner's clock
 *   (America/Los_Angeles), so it is waiting when the day starts.
 * - **monday:** Monday's routine, which reads every focus the week's record
 *   lists, so it needs no ask and starts no run of its own.
 *
 * The hour and the gap are policy (CLAUDE.md, "Policy limits move with the
 * story"): move them here, in a call that moves C2562.
 *
 * A focus with no cadence chosen, or whose ask never reached home, still
 * reaches Monday's routine through the week's record: nothing said is lost.
 */
import type { RustAskBody } from "@some-ui/core-utils"
import {
  addDays,
  askStamp,
  assertNever,
  pacificDay,
  pacificInstant,
} from "@some-ui/core-utils"

/** The cadences a focus can be folded in on, in the order offered. */
export const CADENCES = ["in6h", "tomorrow", "monday"] as const

export type Cadence = (typeof CADENCES)[number]

/** How long after Fold it in a focus folded in "in 6 hours" is due. */
const FOLD_AFTER_MS = 6 * 60 * 60 * 1000

/** The hour on the owner's clock what is asked for the next morning is due. */
const TOMORROW_HOUR = 6

/** 06:00 the day after `said` (ISO 8601), on the owner's clock: when a focus folded in "tomorrow" and a reflection's reply (C2755) are due. */
export function nextMorning(said: string): string {
  const day = addDays(pacificDay(new Date(said)), 1)
  return new Date(pacificInstant(day, TOMORROW_HOUR, 0)).toISOString()
}

/**
 * When a focus folded in at `folded` (ISO 8601) on `cadence` is due, or
 * null for one Monday's routine folds in, which needs no ask.
 */
export function dueOf(cadence: Cadence, folded: string): string | null {
  switch (cadence) {
    case "in6h": {
      return new Date(Date.parse(folded) + FOLD_AFTER_MS).toISOString()
    }
    case "tomorrow": {
      return nextMorning(folded)
    }
    case "monday": {
      return null
    }
    default: {
      return assertNever(cadence)
    }
  }
}

/**
 * The ask for the focus on `line` (its take's line), folded in at `folded`
 * on `cadence`; null for one Monday's routine folds in.
 */
export function focusAsk(
  line: string,
  folded: string,
  cadence: Cadence
): RustAskBody | null {
  const due = dueOf(cadence, folded)
  return due === null
    ? null
    : {
        stamp: askStamp("rust", new Date(folded)),
        ask: "focus",
        due,
        ref: line,
      }
}
