/**
 * What's in the way at a step of a ticket, said aloud (RR33, #4055): a take
 * with a purpose on the week's own desk of takes, never a recorder of its
 * own (C2551). Its line is `<week>:<ticket>:<step>:friction` (`./take-of`),
 * which is also its voice note's `ref` on home.
 *
 * - **Never scored.** It is no bundle item, so Send never names it as an
 *   answer, and home refuses an answer whose take was said for anything
 *   else. The routine reads it from the week's record (RR34).
 * - **It goes home as soon as it is said.** The desk holds every take until
 *   it is let go (`send: "on-confirm"`); a friction take is let go once it
 *   ends, and whatever a past opening couldn't let go is let go at this one
 *   (`settle`), so none waits on a Send that will never name it.
 * - **Every one is kept.** A new take never supersedes the one before: each
 *   is its own note, and the earlier ones stay listed under it.
 * - **Said over the screen** (HS1): that it went, or that the phone couldn't
 *   let it go, is the state's `notice`, which the week's screen shows as a
 *   `Notice`; nothing in the step's layout changes.
 *
 * `stepFriction` is the pure step; `frictionRuntime` runs it over the desk.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { BundleTakes, PatternTake } from "@some-ui/voice-capture"

import type { FrictionStep } from "./take-of"
import { lineOf, takeOf } from "./take-of"

/** The line a friction take of `week`'s `ticket` at `step` is said on. */
export const frictionLine = (
  week: string,
  ticket: string,
  step: FrictionStep
): string => lineOf({ kind: "friction", week, ticket, step })

type FrictionState = {
  /** What the screen says once: a take gone home, or one the phone couldn't let go. */
  readonly notice: "kept" | "notKept" | null
}

type FrictionEvent =
  /** The desk's takes changed, or the week opened (`quiet`: say nothing). */
  | {
      readonly type: "takes"
      readonly takes: ReadonlyArray<PatternTake>
      readonly quiet: boolean
    }
  /** What letting `ids` go came to. */
  | { readonly type: "released"; readonly released: boolean }
  | { readonly type: "noticeDismissed" }

type FrictionEffect = {
  readonly type: "release"
  readonly ids: ReadonlyArray<string>
  readonly quiet: boolean
}

type FrictionStepResult = {
  readonly state: FrictionState
  readonly effects: ReadonlyArray<FrictionEffect>
}

/**
 * The friction takes on the desk that still wait to go home, of any week:
 * one whose screen was left while it was kept goes from whichever week
 * opens next. Those in `skip` (the phone couldn't let them go this
 * opening) are left for the next.
 */
function waitingFriction(
  takes: ReadonlyArray<PatternTake>,
  skip: ReadonlySet<string>
): ReadonlyArray<string> {
  return takes
    .filter(
      (take) =>
        takeOf(take.answers)?.kind === "friction" &&
        take.waits === true &&
        !skip.has(take.id)
    )
    .map((take) => take.id)
}

/** The pure step (`frictionRuntime` runs it); `skip` as `waitingFriction`'s. */
function stepFriction(
  state: FrictionState,
  event: FrictionEvent,
  skip: ReadonlySet<string>
): FrictionStepResult {
  switch (event.type) {
    case "takes": {
      const ids = waitingFriction(event.takes, skip)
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
      return { state: { notice: null }, effects: [] }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type FrictionRuntime = {
  readonly getSnapshot: () => FrictionState
  readonly subscribe: (listener: () => void) => () => void
  /** Starts a friction take of `ticket` at `step`, or stops the one under way. */
  readonly tap: (ticket: string, step: FrictionStep) => void
  readonly dismiss: () => void
  /** The screen is showing: lets go of each friction take as it ends. Returns the detach. */
  readonly attach: () => () => void
}

export function frictionRuntime(
  takes: BundleTakes,
  week: string
): FrictionRuntime {
  let state: FrictionState = { notice: null }
  const listeners = createListeners()
  // Takes the phone couldn't let go this opening: never asked again until
  // the next (`attach`), so a desk that tells its listeners of a release
  // it couldn't keep never loops back here.
  let refused = new Set<string>()
  // A release under way: the desk tells its listeners of it at once, and
  // what it tells is this release's own outcome.
  let releasing = false

  function send(event: FrictionEvent): void {
    const next = stepFriction(state, event, refused)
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
      if (!released) refused = new Set([...refused, ...effect.ids])
      // A take let go as the week opens is one an earlier opening owed:
      // nothing was just said, so nothing is said over the screen.
      if (!effect.quiet || !released) send({ type: "released", released })
    }
  }

  const seen = (quiet: boolean): void => {
    if (releasing) return
    send({ type: "takes", takes: takes.takes.getSnapshot(), quiet })
  }

  /** A friction take is under way or being kept on the desk. */
  const saying = (): boolean => {
    const answers = takes.pattern.getSnapshot().answers
    return answers !== null && takeOf(answers)?.kind === "friction"
  }

  seen(true)

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    tap(ticket, step): void {
      // Stopping is the same tap; a new take never supersedes an earlier.
      takes.pattern.tap(frictionLine(week, ticket, step), null)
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
