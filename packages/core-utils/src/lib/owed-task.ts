import { assertNever } from "./assert-never"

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
 * - the states, owed → scheduled(on?) → done | declined(reason) | lapsed,
 *   each scheduled or done marked by me (`owner`) or by the outside signal
 *   (`signal`);
 * - the rule that my answer always stands over the signal, in whatever
 *   order they arrive (`taskState`), and that the signal settles only a
 *   task still owed past its day (`dueDay`).
 *
 *     owed ──(owner)──▶ scheduled(on?) ──(owner)──▶ done
 *       │──(owner)──▶ done | declined(reason)
 *       │──(signal, past its day)──▶ scheduled(on?) | done | lapsed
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

/** What I answered, in the node's terms; each domain maps its own answers to it. */
export type OwnerAnswer<Reason> =
  | { readonly answer: "scheduled"; readonly on?: string }
  | { readonly answer: "done" }
  | { readonly answer: "declined"; readonly reason: Reason }

/** What the outside signal showed of a task left owed past its day. */
export type TaskSignal =
  | { readonly settled: "scheduled"; readonly on?: string }
  | { readonly settled: "done" }
  | { readonly settled: "lapsed" }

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
    default: {
      return assertNever(signal)
    }
  }
}

/**
 * The day a task still ahead of me is for (#3844): the day it is scheduled
 * on, else `named`, the day it arrived naming; null when neither says one,
 * and once it is done, declined or lapsed, when nothing is ahead to prepare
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
    case "lapsed": {
      return null
    }
    default: {
      return assertNever(state)
    }
  }
}

/** `day` (YYYY-MM-DD) moved on by `n` calendar days. */
function plusDays(day: string, n: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + n)
  return at.toISOString().slice(0, 10)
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
  return by ?? plusDays(arrived, defaultDays)
}

/**
 * The `mailto:` link that opens my mail app with a ready reply (RFC 6068):
 * addressed, with its subject and body, line breaks as CRLF. Nothing sends
 * until I do.
 */
export function mailtoOf(act: TaskAct & { via: "reply" }): string {
  const encode = (text: string): string =>
    encodeURIComponent(text.replace(/\r?\n/g, "\r\n"))
  const to = encodeURIComponent(act.to).replace(/%40/g, "@")
  return `mailto:${to}?subject=${encode(act.subject)}&body=${encode(act.body)}`
}
