/**
 * When the gap deck comes (#3845): at a random moment, never sooner than the
 * policy's apart after it was last shown, up to its spread later (C2181).
 * Pure: the draw, a number in [0, 1), comes in with the moment it was shown.
 */
import type { ClockPolicy } from "@/lib/clock/policy"
import type { Minute } from "@/lib/clock/types"
import { STEP } from "@/lib/clock/types"

/** When the deck may come next, once shown at `shown` with `draw`: on the plan's step. */
export function nextDeck(
  shown: Minute,
  draw: number,
  policy: ClockPolicy
): Minute {
  const { apartMinutes, spreadMinutes } = policy.deck
  const spread =
    Math.floor((Math.min(Math.max(draw, 0), 0.999) * spreadMinutes) / STEP) *
    STEP
  return shown + apartMinutes + spread
}

/** Whether the deck may come at `now`: never shown on this phone, or its next moment is reached. */
export const deckDue = (next: Minute | null, now: Minute): boolean =>
  next === null || now >= next
