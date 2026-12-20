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
import {
  addDays,
  assertNever,
  pacificDay,
  pacificInstant,
} from "@some-ui/core-utils"

/** The cadences a focus can be folded in on, in the order offered. */
export const CADENCES = ["in6h", "tomorrow", "monday"] as const

export type Cadence = (typeof CADENCES)[number]

/** How long after it was said a focus folded in "in 6 hours" is due. */
const FOLD_AFTER_MS = 6 * 60 * 60 * 1000

/** The hour on the owner's clock a focus folded in "tomorrow" is due. */
const TOMORROW_HOUR = 6

/**
 * An ask of the Rust Rounds routine as the phone sends it home
 * (`PUT /routine/prompts/:stamp`, paulgsc/server#1584): what it asks, when
 * it is due, and the take or paste it is about, never a copy of it. Home
 * files it for the mailbox as `some-ui.rust-ask/1` (C2561), its `stamp`
 * there the body's `prompt`. `try` is RR36's, a guess a chat brought back;
 * `focus` is RR34's.
 */
export type RoundsAsk = {
  /** `rust-` and the moment it was asked, to the millisecond. */
  readonly stamp: string
  readonly ask: "try" | "focus"
  /** When the routine should answer it, ISO 8601. */
  readonly due: string
  /** The line of the take or paste it is about. */
  readonly ref: string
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
      const day = addDays(pacificDay(new Date(folded)), 1)
      return new Date(pacificInstant(day, TOMORROW_HOUR, 0)).toISOString()
    }
    case "monday": {
      return null
    }
    default: {
      return assertNever(cadence)
    }
  }
}

/** `rust-` and `at` (ISO 8601, UTC) to the millisecond: an ask's stamp. */
export function askStamp(at: string): string {
  const compact = new Date(at).toISOString().replaceAll(/[-:.]/g, "")
  return `rust-${compact}`
}

/**
 * The ask for the focus on `line` (its take's line), folded in at `folded`
 * on `cadence`; null for one Monday's routine folds in.
 */
export function focusAsk(
  line: string,
  folded: string,
  cadence: Cadence
): RoundsAsk | null {
  const due = dueOf(cadence, folded)
  return due === null
    ? null
    : { stamp: askStamp(folded), ask: "focus", due, ref: line }
}
