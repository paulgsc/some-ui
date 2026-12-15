/**
 * One gap deck card being answered (#3845), as a closed state and a pure
 * `step`, on the shipped dial's faces:
 *
 * - `ring`: a ring of modes, turned and drilled as the dial's is, choosing
 *   what happened from `from` to the card's end. An unsaid card opens here,
 *   on Clock's guess when it had one.
 * - `end`: a stuck card's time face, its hand turned back to when the
 *   check-in really ended, within the stretch. At the cap's own end it says
 *   "yes, really": the task is said over the whole stretch. An unended
 *   card's too: its hand turned on from the last known minute to when they
 *   left, the place said from that minute to there.
 *
 * A step that answers the card returns the answer; what keeps it is
 * `keeping.ts`'s.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Card, DeckAnswer } from "@/lib/clock/deck"
import type { Mode, ModeTree } from "@/lib/clock/modes"
import { parentOf } from "@/lib/clock/modes"
import type { Minute } from "@/lib/clock/types"
import { STEP } from "@/lib/clock/types"

export type CardState =
  | {
      readonly at: "ring"
      readonly under: Mode | null
      readonly marked: Mode
      /** Where what is chosen starts: the gap's start, or a stuck check-in's real end. */
      readonly from: Minute
    }
  | { readonly at: "end"; readonly hand: Minute }

export type CardEvent =
  /** The ring turned to `mode`. */
  | { readonly type: "turn"; readonly mode: Mode }
  /** A tap on the hub: go in, choose a task, or say where the stuck one ended. */
  | { readonly type: "hub" }
  /** Back up to the ring above. */
  | { readonly type: "up" }
  /** The time face turned by `minutes`. */
  | { readonly type: "drag"; readonly minutes: number }
  /** The finger let go of the time face. */
  | { readonly type: "settle" }
  | { readonly type: "forgot" }

/** Where the hand settles: a quarter hour. */
const QUARTER = 15

const AT_PLACES = { under: null, marked: "home" } as const

/** Where a card opens. */
export function cardStart(card: Card): CardState {
  switch (card.kind) {
    case "unsaid": {
      return card.guess === null
        ? { at: "ring", ...AT_PLACES, from: card.from }
        : {
            at: "ring",
            under: parentOf(card.guess),
            marked: card.guess,
            from: card.from,
          }
    }
    case "stuck":
    case "unended": {
      return { at: "end", hand: card.endGuess }
    }
    default: {
      return assertNever(card)
    }
  }
}

/** The hand's bounds: a step in (past the last known, for an unended card), up to the card's end. */
const handIn = (card: Card, m: Minute): Minute =>
  Math.min(
    card.until,
    Math.max((card.kind === "unended" ? card.known : card.from) + STEP, m)
  )

export function cardStep(
  card: Card,
  state: CardState,
  event: CardEvent,
  modes: ModeTree
): { readonly state: CardState; readonly answer: DeckAnswer | null } {
  const stay = { state, answer: null }
  switch (event.type) {
    case "turn": {
      return state.at === "ring" &&
        modes.ringOf(state.under).includes(event.mode)
        ? { state: { ...state, marked: event.mode }, answer: null }
        : stay
    }
    case "hub": {
      if (state.at === "end") {
        // When they left: the place said from the last known minute to the
        // hand, never over what was sensed before it.
        if (card.kind === "unended")
          return {
            state,
            answer: {
              case: "task",
              task: card.task,
              from: card.known,
              until: state.hand,
            },
          }
        if (card.kind === "stuck" && state.hand >= card.until)
          return {
            state,
            answer:
              card.task === null
                ? {
                    case: "really",
                    checkIn: card.checkIn,
                    from: card.from,
                    until: card.until,
                  }
                : {
                    case: "task",
                    task: card.task,
                    from: card.from,
                    until: card.until,
                  },
          }
        return {
          state: {
            at: "ring",
            ...AT_PLACES,
            from: Math.min(state.hand, card.until - STEP),
          },
          answer: null,
        }
      }
      if (modes.isTask(state.marked))
        return {
          state,
          answer: {
            case: "task",
            task: state.marked,
            from: state.from,
            until: card.until,
          },
        }
      const first = modes.ringOf(state.marked).at(0)
      return first === undefined
        ? stay
        : {
            state: { ...state, under: state.marked, marked: first },
            answer: null,
          }
    }
    case "up": {
      return state.at === "ring" && state.under !== null
        ? {
            state: {
              ...state,
              under: parentOf(state.under),
              marked: state.under,
            },
            answer: null,
          }
        : stay
    }
    case "drag": {
      return state.at === "end"
        ? {
            state: {
              at: "end",
              hand: handIn(card, state.hand + event.minutes),
            },
            answer: null,
          }
        : stay
    }
    case "settle": {
      return state.at === "end"
        ? {
            state: {
              at: "end",
              hand: handIn(card, Math.round(state.hand / QUARTER) * QUARTER),
            },
            answer: null,
          }
        : stay
    }
    case "forgot": {
      const from =
        card.kind === "unended"
          ? card.known
          : state.at === "end"
            ? Math.min(state.hand, card.until - STEP)
            : state.from
      return {
        state,
        answer: { case: "unrecalled", from, until: card.until },
      }
    }
    default: {
      return assertNever(event)
    }
  }
}
