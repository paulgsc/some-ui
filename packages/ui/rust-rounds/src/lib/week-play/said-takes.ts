/**
 * Takes that go home as soon as they are said (C2551): what's in the way at
 * a step of a ticket (RR33, #4055), `<week>:<ticket>:<step>:friction`, and a
 * focus said for the routine to fold into the week (RR34, #4056),
 * `<week>:FOCUS:<at>`, and a reflection on a reading (RR40, #4156),
 * `<week>:<ticket>:reading:<n>:<at>` (`./take-of`'s `goesAtOnce`). Each is a take with a
 * purpose on the week's own desk of takes, never a recorder of its own, and
 * its line is also its voice note's `ref` on home.
 *
 * - **Never scored.** Neither is a bundle item, so Send never names one as
 *   an answer, and home refuses an answer whose take was said for anything
 *   else. The routine reads them from the week's record (RR34).
 * - **It goes home as soon as it is said.** The desk holds every take until
 *   it is let go (`send: "on-confirm"`); one of these is let go once it
 *   ends, and whatever a past opening couldn't let go is let go at this one
 *   (`settle`), so none waits on a Send that will never name it.
 * - **Every one is kept.** A new take never supersedes the one before: each
 *   is its own note, and the earlier ones stay listed under it.
 * - **Said over the screen** (HS1): that it went, or that the phone couldn't
 *   let it go, is the state's `notice`, which the week's screen shows as a
 *   `Notice`; nothing in the step's layout changes.
 *
 * `stepSaid` is the pure step; `saidTakesRuntime` runs it over the desk.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { BundleTakes, PatternTake } from "@some-ui/voice-capture"

import type { FrictionStep } from "./take-of"
import { goesAtOnce, isSaidAtOnceLine, lineOf, takeOf } from "./take-of"

/** The line a friction take of `week`'s `ticket` at `step` is said on. */
export const frictionLine = (
  week: string,
  ticket: string,
  step: FrictionStep
): string => lineOf({ kind: "friction", week, ticket, step })

/** The line a focus said in `week`, started at `at` (ISO 8601), is said on. */
export const focusLine = (week: string, at: string): string =>
  lineOf({ kind: "focus", week, at })

/** Whether `line` is a reflection's on reading `n` of `week`'s `ticket`, whenever it was said. */
export const isOnReading =
  (week: string, ticket: string, n: number) =>
  (line: string): boolean => {
    const of = takeOf(line)
    return (
      of?.kind === "reading" &&
      of.week === week &&
      of.ticket === ticket &&
      of.n === n
    )
  }

/** What a take that goes at once is said for, within its week. */
type Said =
  | {
      readonly kind: "friction"
      readonly ticket: string
      readonly step: FrictionStep
    }
  | { readonly kind: "focus"; readonly at: string }
  /** Each reflection is its own: the tap that starts it says when. */
  | { readonly kind: "reading"; readonly ticket: string; readonly n: number }

type SaidState = {
  /** What the screen says once: a take gone home, or one the phone couldn't let go. */
  readonly notice: "kept" | "notKept" | null
}

type SaidEvent =
  /** The desk's takes changed, or the week opened (`quiet`: say nothing). */
  | {
      readonly type: "takes"
      readonly takes: ReadonlyArray<PatternTake>
      readonly quiet: boolean
    }
  /** What letting `ids` go came to. */
  | { readonly type: "released"; readonly released: boolean }
  /** Closed, or another take tapped: what it said was of the one before. */
  | { readonly type: "noticeDismissed" }

type SaidEffect = {
  readonly type: "release"
  readonly ids: ReadonlyArray<string>
  readonly quiet: boolean
}

type SaidStepResult = {
  readonly state: SaidState
  readonly effects: ReadonlyArray<SaidEffect>
}

/**
 * The takes on the desk that go at once and still wait to go home, of any week:
 * one whose screen was left while it was kept goes from whichever week
 * opens next. Those in `skip` (the phone couldn't let them go this
 * opening) are left for the next.
 */
function waitingSaid(
  takes: ReadonlyArray<PatternTake>,
  skip: ReadonlySet<string>
): ReadonlyArray<string> {
  return takes
    .filter((take) => {
      const of = takeOf(take.answers)
      return (
        of !== null &&
        goesAtOnce(of) &&
        take.waits === true &&
        !skip.has(take.id)
      )
    })
    .map((take) => take.id)
}

/** The pure step (`saidTakesRuntime` runs it); `skip` as `waitingSaid`'s. */
function stepSaid(
  state: SaidState,
  event: SaidEvent,
  skip: ReadonlySet<string>
): SaidStepResult {
  switch (event.type) {
    case "takes": {
      const ids = waitingSaid(event.takes, skip)
      return {
        state,
        effects:
          ids.length === 0
            ? []
            : [{ type: "release", ids, quiet: event.quiet }],
      }
    }
    case "released": {
      return {
        state: { notice: event.released ? "kept" : "notKept" },
        effects: [],
      }
    }
    case "noticeDismissed": {
      return {
        state: state.notice === null ? state : { notice: null },
        effects: [],
      }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type SaidTakesRuntime = {
  readonly getSnapshot: () => SaidState
  readonly subscribe: (listener: () => void) => () => void
  /** Starts a take for `said`, or stops the one under way. */
  readonly tap: (said: Said) => void
  readonly dismiss: () => void
  /** The screen is showing: lets go of each such take as it ends. Returns the detach. */
  readonly attach: () => () => void
}

/** The line `said`, tapped at `at` (ISO 8601), is said on in `week`. */
function saidLine(week: string, said: Said, at: string): string {
  switch (said.kind) {
    case "friction": {
      return frictionLine(week, said.ticket, said.step)
    }
    case "focus": {
      return focusLine(week, said.at)
    }
    case "reading": {
      return lineOf({ ...said, week, at })
    }
    default: {
      return assertNever(said)
    }
  }
}

export function saidTakesRuntime(
  takes: BundleTakes,
  week: string,
  /** Milliseconds since the epoch. */
  now: () => number,
  /** Called each time takes were let go home, the screen since left or not. */
  gone: () => void = () => undefined
): SaidTakesRuntime {
  let state: SaidState = { notice: null }
  const listeners = createListeners()
  // Takes the phone couldn't let go this opening: never asked again until
  // the next (`attach`), so a desk that tells its listeners of a release
  // it couldn't keep never loops back here.
  let refused = new Set<string>()
  // A release under way: the desk tells its listeners of it at once, and
  // what it tells is this release's own outcome.
  let releasing = false

  function send(event: SaidEvent): void {
    const next = stepSaid(state, event, refused)
    if (next.state !== state) {
      state = next.state
      listeners.notify()
    }
    for (const effect of next.effects) {
      releasing = true
      let released: boolean
      try {
        released = takes.release(effect.ids)
      } finally {
        releasing = false
      }
      if (released) gone()
      else refused = new Set([...refused, ...effect.ids])
      // A take let go as the week opens is one an earlier opening owed:
      // nothing was just said, so nothing is said over the screen.
      if (!effect.quiet || !released) send({ type: "released", released })
    }
  }

  const seen = (quiet: boolean): void => {
    if (releasing) return
    send({ type: "takes", takes: takes.takes.getSnapshot(), quiet })
  }

  /** A take that goes at once is under way or being kept on the desk. */
  const saying = (): boolean =>
    isSaidAtOnceLine(takes.pattern.getSnapshot().answers)

  seen(true)

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    tap(said): void {
      // Stopping is the same tap, whose line the pattern passes over; a new
      // take never supersedes an earlier.
      const at = new Date(now()).toISOString()
      send({ type: "noticeDismissed" })
      takes.pattern.tap(saidLine(week, said, at), null)
    },
    dismiss: () => send({ type: "noticeDismissed" }),
    attach(): () => void {
      refused = new Set()
      seen(true)
      const stop = takes.takes.subscribe(() => seen(false))
      return (): void => {
        if (!saying()) {
          stop()
          return
        }
        // Left while one was said: the desk lists it kept before the
        // pattern says it is over, so both are heard until the pattern
        // does, and whatever then waits is let go once more.
        const stopPattern = takes.pattern.subscribe(() => {
          if (saying()) return
          seen(false)
          stop()
          stopPattern()
        })
      }
    },
  }
}
