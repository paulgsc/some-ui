import { assertNever } from "./assert-never"
import { addDays } from "./date-utils"
import { encodeText } from "./string-utils"

/**
 * An owed task (#3826, JOBMAIL-ACT): the generic node behind every flow
 * where something arrives, I act on it in the app, and it is reconciled
 * later. The owner, 2026-12-10: "our mobile APK is going to become the
 * one-stop shop for all of our life things … let's not be too happy pattern
 * overfit when we are implementing the patterns for this one, for the job."
 *
 * A domain is a member: it supplies its closed union of kinds and the words
 * for each, the files that carry a task and what I answer, its outside
 * signal (jobs: my mail) and its policy for a task with no day. This module
 * holds only what is the same for every member:
 *
 * - the act, one of a closed set: open a page (`link`), or open my mail app
 *   with a reply addressed and written, for me to send (`reply`);
 * - the states, owed → scheduled(on?) → done | declined(reason) | lapsed |
 *   cancelled (by the other side),
 *   each scheduled or done marked by me (`owner`) or by the outside signal
 *   (`signal`);
 * - the rule that my answer always stands over the signal, in whatever
 *   order they arrive (`taskState`), and what the signal may still say of
 *   a task (`signalMay`): a verdict only on a task still owed past its day
 *   (`dueDay`), and before that, or once I scheduled it, only that it is
 *   booked, so a confirmation is evidence for its task, never a new one.
 *
 *     owed ──(owner)──▶ scheduled(on?) ──(owner)──▶ done
 *       │──(owner)──▶ done | declined(reason)
 *       │──(signal, any day)──▶ scheduled(on?)
 *       │──(signal, past its day)──▶ done | lapsed
 *     scheduled(owner) ──(signal, any day)──▶ scheduled(owner), its booking seen
 *     scheduled ──(signal, past its day)──▶ done, or mine with that seen beside it
 *
 * Pure, with no dependency, so any domain's package can hold it.
 */

/** How a task is done from the app. */
export type TaskAct =
  | { readonly via: "link"; readonly url: string }
  | {
      readonly via: "reply"
      readonly to: string
      readonly subject: string
      readonly body: string
    }

/** Who moved a task there: me, or the domain's outside signal. */
export type TaskBy = "owner" | "signal"

/** Where a task stands. */
export type TaskState<Reason> =
  | { readonly state: "owed" }
  | {
      readonly state: "scheduled"
      readonly on: string | null
      readonly by: TaskBy
    }
  | { readonly state: "done"; readonly by: TaskBy }
  | { readonly state: "declined"; readonly reason: Reason }
  | { readonly state: "lapsed" }
  /** It was booked, and the other side called it off: nothing is left to do. */
  | { readonly state: "cancelled" }

/** What I answered, in the node's terms; each domain maps its own answers to it. */
export type OwnerAnswer<Reason> =
  | { readonly answer: "scheduled"; readonly on?: string }
  | { readonly answer: "done" }
  | { readonly answer: "declined"; readonly reason: Reason }

/** What the outside signal showed of a task. */
export type TaskSignal =
  | { readonly settled: "scheduled"; readonly on?: string }
  | { readonly settled: "done" }
  | { readonly settled: "lapsed" }
  | { readonly settled: "cancelled" }

/**
 * Where a task stands, from my answer and the signal's settlement, either
 * absent. Mine stands over the signal's, whatever came first.
 */
export function taskState<Reason>(
  owner: OwnerAnswer<Reason> | null,
  signal: TaskSignal | null
): TaskState<Reason> {
  if (owner !== null) {
    switch (owner.answer) {
      case "scheduled": {
        return { state: "scheduled", on: owner.on ?? null, by: "owner" }
      }
      case "done": {
        return { state: "done", by: "owner" }
      }
      case "declined": {
        return { state: "declined", reason: owner.reason }
      }
      default: {
        return assertNever(owner)
      }
    }
  }
  if (signal === null) return { state: "owed" }
  switch (signal.settled) {
    case "scheduled": {
      return { state: "scheduled", on: signal.on ?? null, by: "signal" }
    }
    case "done": {
      return { state: "done", by: "signal" }
    }
    case "lapsed": {
      return { state: "lapsed" }
    }
    case "cancelled": {
      return { state: "cancelled" }
    }
    default: {
      return assertNever(signal)
    }
  }
}

/**
 * The day a task still ahead of me is for (#3844): the day it is scheduled
 * on, else `named`, the day it arrived naming; null when neither says one,
 * and once it is done, declined, lapsed or cancelled, when nothing is ahead to prepare
 * for.
 */
export function dayAhead<Reason>(
  state: TaskState<Reason>,
  named: string | null
): string | null {
  switch (state.state) {
    case "owed": {
      return named
    }
    case "scheduled": {
      return state.on ?? named
    }
    case "done":
    case "declined":
    case "lapsed":
    case "cancelled": {
      return null
    }
    default: {
      return assertNever(state)
    }
  }
}

/**
 * What the outside signal may still settle a task as, once, from where it
 * stands, whether the signal already settled it, and whether its day has
 * passed (#3843):
 *
 * - owed past its day: whatever the signal shows (scheduled, done, lapsed);
 * - owed before its day, or scheduled: scheduled, a booking's confirmation;
 *   a scheduled one past its day also done, never lapsed, since it was
 *   booked. It never rules a task done or lapsed early, and never moves one
 *   I answered: mine stands (`taskState`);
 * - settled by the signal already, or done, declined, lapsed or cancelled:
 *   nothing.
 */
export function signalMay(
  state: TaskState<unknown>,
  signalled: boolean,
  pastDue: boolean
): ReadonlyArray<TaskSignal["settled"]> {
  if (signalled) return []
  switch (state.state) {
    case "owed": {
      return pastDue ? ["scheduled", "done", "lapsed"] : ["scheduled"]
    }
    case "scheduled": {
      return pastDue ? ["scheduled", "done"] : ["scheduled"]
    }
    case "done":
    case "declined":
    case "lapsed":
    case "cancelled": {
      return []
    }
    default: {
      return assertNever(state)
    }
  }
}

/**
 * The day a task falls due: the day it names, else `defaultDays` after the
 * day it arrived (the domain's policy).
 */
export function taskDueDay(
  by: string | null,
  arrived: string,
  defaultDays: number
): string {
  return by ?? addDays(arrived, defaultDays)
}

/** The `mailto:` link that opens my mail app on a new message to `to`. */
export const mailtoAddress = (to: string): string =>
  `mailto:${encodeText(to).replace(/%40/g, "@")}`

/**
 * The `mailto:` link that opens my mail app with a ready reply (RFC 6068):
 * addressed, with its subject and body, line breaks as CRLF. Nothing sends
 * until I do.
 */
export function mailtoOf(act: TaskAct & { via: "reply" }): string {
  const encode = (text: string): string =>
    encodeText(text.replace(/\r?\n/g, "\r\n"))
  return `${mailtoAddress(act.to)}?subject=${encode(act.subject)}&body=${encode(act.body)}`
}
