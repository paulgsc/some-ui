/**
 * Dragging down from the top of a phone page to check again (PULL0, #2457):
 * the gesture's whole policy, as one state union and a pure `step`.
 *
 * A drag arms only when it starts with the page at its top, off any surface
 * that claims the pointer upright (a vertical pager's deck, a drag-and-drop
 * list), goes down before it goes sideways or up by the shared pager's one
 * direction lock (`lockOf`, `SLOP_PX`, GES5), and travels `ARM_PX` (after
 * `RESISTANCE`). Letting
 * go armed checks again; letting go short of that does nothing. One check at
 * a time until its deadline: while one is out a new drag is ignored, even
 * after the page moved on (`left`), when the check is still out but shows
 * nothing and its answer paints nothing. A check that has not answered by
 * `CHECK_MS` (a read paused mid-retry by a lost connection never does)
 * ends there, saying what couldn't be read or, where nothing failed, what is
 * still being read, which shows once it comes. The next pull may start
 * another while its reads still run; the late answer is dropped. "Not now" (`letGo`, WT1) ends one at once, the
 * same way. `./runtime` runs the
 * effects over the page's touches and its reads; React only shows the state
 * (`components/pull-to-check`).
 *
 * The page is never reloaded (epic #2456, D3): checking again re-reads what is
 * on screen, and what is in hand stays.
 */
import { assertNever } from "@some-ui/core-utils"
import { lockOf } from "@some-ui/shared"

import { CHECK_MS } from "./policy"

/** How far the indicator travels per pixel the finger does: the pull resists. */
export const RESISTANCE = 0.5
/** The indicator's travel at which letting go checks again. */
export const ARM_PX = 64
/** The furthest the indicator travels, however far the finger goes. */
export const MAX_PX = 96
/** How long "Up to date" stays before the indicator goes. */
export const DONE_MS = 2_000
/** How long a check that could not finish stays said. */
export const FAILED_MS = 5_000
export type Point = { readonly x: number; readonly y: number }

export type Phase =
  /** Nothing in hand, nothing showing. */
  | { readonly kind: "idle" }
  /** A finger down at the page's top, its direction not yet known. */
  | { readonly kind: "tracking"; readonly from: Point }
  /** Going down, short of `ARM_PX`: letting go does nothing. */
  | {
      readonly kind: "pulling"
      readonly from: Point
      readonly distance: number
    }
  /** Down past `ARM_PX`: letting go checks again. */
  | { readonly kind: "armed"; readonly from: Point; readonly distance: number }
  /**
   * Pull number `pull` is checking; `shown` until the page that asked moves
   * on, after which it is still out but its answer paints nothing.
   */
  | {
      readonly kind: "checking"
      readonly pull: number
      readonly shown: boolean
    }
  /** Pull `pull` finished at `at` (epoch ms). */
  | { readonly kind: "done"; readonly pull: number; readonly at: number }
  /**
   * Pull `pull` could not read everything again, at `at`: `offline` when
   * the phone had no connection to read with, else `unread` names what, as
   * the person knows it (empty when nothing said what).
   */
  | {
      readonly kind: "failed"
      readonly pull: number
      readonly at: number
      readonly offline: boolean
      readonly unread: ReadonlyArray<string>
      /** What of it was last read when, where a screen knows. */
      readonly last?: LastRead
      /** What was still being read at the pull's deadline, nothing having failed. */
      readonly still?: ReadonlyArray<string>
    }

/** One thing a pull couldn't read, and when it last was (epoch ms). */
export type LastRead = { readonly what: string; readonly at: number }

export type PullState = {
  /** Pulls checked so far: the next one is `pulls + 1`. */
  readonly pulls: number
  readonly phase: Phase
}

export const INITIAL_PULL: PullState = { pulls: 0, phase: { kind: "idle" } }

export type PullEvent =
  /** A finger came down; `atTop` when nothing under it is scrolled down. */
  | {
      readonly type: "touchStart"
      readonly at: Point
      readonly atTop: boolean
      readonly fingers: number
    }
  | { readonly type: "touchMove"; readonly at: Point }
  | { readonly type: "touchEnd" }
  | { readonly type: "touchCancel" }
  /** Pull `pull`'s check ended at `at`, how `end` says. */
  | {
      readonly type: "settled"
      readonly pull: number
      readonly end: CheckEnd
      readonly at: number
    }
  /** Pull `pull`'s outcome has been shown long enough. */
  | { readonly type: "faded"; readonly pull: number }
  /** The page moved to another route, or the gesture was taken away. */
  | { readonly type: "left" }
  /**
   * The person stopped waiting on the check shown ("Not now", WT1): back to
   * nothing, its late answer dropped, and a new pull may start while its
   * reads still run, as after its deadline.
   */
  | { readonly type: "letGo" }

/**
 * How a check ended: everything read again, nothing read for want of a
 * connection, or something could not be read (or did not answer in time),
 * `what` naming it as the person knows it.
 */
export type CheckEnd =
  | { readonly kind: "read" }
  | { readonly kind: "offline" }
  | {
      readonly kind: "unread"
      readonly what: ReadonlyArray<string>
      readonly last?: LastRead
    }
  /** Its deadline came with `what` still being read, and nothing failed. */
  | { readonly kind: "still"; readonly what: ReadonlyArray<string> }

export type PullEffect =
  /** Read again what the page shows, then answer `settled` for `pull`. */
  | { readonly kind: "check"; readonly pull: number }
  /** Answer `settled` for `pull` after `afterMs`, if nothing did: how far it got. */
  | {
      readonly kind: "deadline"
      readonly pull: number
      readonly afterMs: number
    }
  /** Answer `faded` for `pull` after `afterMs`. */
  | { readonly kind: "fade"; readonly pull: number; readonly afterMs: number }

type Step = readonly [PullState, ReadonlyArray<PullEffect>]

const IDLE: Phase = { kind: "idle" }

const stay = (state: PullState): Step => [state, []]
const to = (state: PullState, phase: Phase): Step => [{ ...state, phase }, []]

/** Whether a finger is on the page in this phase. */
const inHand = (
  phase: Phase
): phase is Extract<Phase, { kind: "tracking" | "pulling" | "armed" }> =>
  phase.kind === "tracking" ||
  phase.kind === "pulling" ||
  phase.kind === "armed"

/** The indicator's travel for a finger `dy` below where it came down. */
export const travel = (dy: number): number =>
  Math.min(MAX_PX, Math.max(0, dy) * RESISTANCE)

/** Where a finger at `at` puts a drag that came down at `from`. */
function dragged(from: Point, at: Point): Phase {
  const dy = at.y - from.y
  if (dy <= 0) return IDLE
  const distance = travel(dy)
  return distance >= ARM_PX
    ? { kind: "armed", from, distance }
    : { kind: "pulling", from, distance }
}

function touchStart(
  state: PullState,
  event: Extract<PullEvent, { type: "touchStart" }>
): Step {
  const { phase } = state
  // One check at a time: a drag while one is out is the page's own.
  if (phase.kind === "checking") return stay(state)
  // A second finger is a pinch, never a pull.
  if (event.fingers !== 1) return inHand(phase) ? to(state, IDLE) : stay(state)
  if (event.atTop) return to(state, { kind: "tracking", from: event.at })
  return inHand(phase) ? to(state, IDLE) : stay(state)
}

function touchMove(state: PullState, at: Point): Step {
  const { phase } = state
  if (phase.kind === "tracking") {
    // Sideways is a swipe, and up is the page scrolling: neither is a pull.
    const lock = lockOf(phase.from, at)
    if (lock === null) return stay(state)
    if (lock === "x" || at.y < phase.from.y) return to(state, IDLE)
    return to(state, dragged(phase.from, at))
  }
  if (phase.kind === "pulling" || phase.kind === "armed") {
    return to(state, dragged(phase.from, at))
  }
  return stay(state)
}

/** The next state, and the effects that take it there. Pure. */
export function step(state: PullState, event: PullEvent): Step {
  const { phase } = state
  switch (event.type) {
    case "touchStart": {
      return touchStart(state, event)
    }
    case "touchMove": {
      return touchMove(state, event.at)
    }
    case "touchEnd": {
      if (phase.kind === "armed") {
        const pull = state.pulls + 1
        return [
          { pulls: pull, phase: { kind: "checking", pull, shown: true } },
          [
            { kind: "check", pull },
            { kind: "deadline", pull, afterMs: CHECK_MS },
          ],
        ]
      }
      return inHand(phase) ? to(state, IDLE) : stay(state)
    }
    case "touchCancel": {
      return inHand(phase) ? to(state, IDLE) : stay(state)
    }
    case "settled": {
      // Only the first answer for the pull that is out counts: the deadline
      // after the reads, or the reads after the deadline, find it gone.
      if (phase.kind !== "checking" || phase.pull !== event.pull) {
        return stay(state)
      }
      // The page that asked has moved on: its answer paints nothing.
      if (!phase.shown) return to(state, IDLE)
      const { pull, at } = event
      const { end } = event
      const [ended, afterMs]: readonly [Phase, number] =
        end.kind === "read"
          ? [{ kind: "done", pull, at }, DONE_MS]
          : [
              {
                kind: "failed",
                pull,
                at,
                offline: end.kind === "offline",
                unread: end.kind === "unread" ? end.what : [],
                ...(end.kind === "unread" && end.last !== undefined
                  ? { last: end.last }
                  : {}),
                ...(end.kind === "still" ? { still: end.what } : {}),
              },
              FAILED_MS,
            ]
      return [{ ...state, phase: ended }, [{ kind: "fade", pull, afterMs }]]
    }
    case "faded": {
      return (phase.kind === "done" || phase.kind === "failed") &&
        phase.pull === event.pull
        ? to(state, IDLE)
        : stay(state)
    }
    case "left": {
      // A check still out stays out, unseen: one at a time.
      if (phase.kind === "checking") {
        return phase.shown ? to(state, { ...phase, shown: false }) : stay(state)
      }
      return phase.kind === "idle" ? stay(state) : to(state, IDLE)
    }
    case "letGo": {
      return phase.kind === "checking" && phase.shown
        ? to(state, IDLE)
        : stay(state)
    }
    default: {
      return assertNever(event)
    }
  }
}
