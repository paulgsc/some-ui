/**
 * Every word the drag-down indicator says (PULL0). Pure, and the one place
 * they live, so they stay in the person's terms: what the page is doing and
 * since when, never the machinery behind it (`__tests__/words.test.ts`).
 */
import { assertNever } from "@some-ui/core-utils"

import { whenSaid } from "@/lib/journey"

import type { LastRead, Phase } from "./model"

/** A moment as the time of day: when a check ended is always today. */
const timeOfDay = (at: number): string =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })

/** "a, b, and c": the indicator speaks English, as every screen here does. */
const AND = new Intl.ListFormat("en", { type: "conjunction" })

/** The most a failure names before it counts the rest. */
const NAMED = 2

/**
 * `names` as a list the pill can hold: two at most, then how many more (three
 * long names don't fit a narrow phone's two lines).
 */
const listed = (names: ReadonlyArray<string>, most = NAMED): string =>
  AND.format(
    names.length > most
      ? [...names.slice(0, most), `${names.length - most} more`]
      : names
  )

export const PULL_WORDS = {
  pulling: "Drag down to check again",
  armed: "Let go to check again",
  checking: "Checking again…",
  done: (when: string): string => `Up to date at ${when}`,
  /** What the queries and loaders of the page in view are, when one fails. */
  page: "this page",
  /** `unread` names what could not be read; empty when nothing said what. */
  failed: (unread: ReadonlyArray<string>): string =>
    unread.length === 0
      ? "Couldn’t check everything just now"
      : `Couldn’t check ${listed(unread)} just now`,
  /** The same where a screen knows when one of them was last read: that one is named with it. */
  failedSince: (
    unread: ReadonlyArray<string>,
    what: string,
    when: string
  ): string =>
    unread.length === 1
      ? `Couldn’t check ${what} just now. Last read: ${when}`
      : `Couldn’t check just now. Last read of ${what}: ${when}`,
  /** `still` is being read past a pull's time, with nothing failed. */
  still: (still: ReadonlyArray<string>): string =>
    still.length === 0
      ? "Still checking"
      : `Still checking ${listed(still, 1)}`,
  offline: "No connection: showing what was here",
} as const

/** What the indicator says in `phase`, or null when it shows nothing. */
export function pullWords(
  phase: Phase,
  when: (at: number) => string = timeOfDay,
  lastWhen: (last: LastRead, now: number) => string = ({ at }, now) =>
    whenSaid(new Date(at).toISOString(), new Date(now))
): string | null {
  switch (phase.kind) {
    case "idle":
    case "tracking": {
      return null
    }
    case "pulling": {
      return PULL_WORDS.pulling
    }
    case "armed": {
      return PULL_WORDS.armed
    }
    case "checking": {
      return phase.shown ? PULL_WORDS.checking : null
    }
    case "done": {
      return PULL_WORDS.done(when(phase.at))
    }
    case "failed": {
      const { offline, unread, last, still, at } = phase
      if (offline) return PULL_WORDS.offline
      if (still !== undefined) return PULL_WORDS.still(still)
      return last === undefined
        ? PULL_WORDS.failed(unread)
        : PULL_WORDS.failedSince(unread, last.what, lastWhen(last, at))
    }
    default: {
      return assertNever(phase)
    }
  }
}
