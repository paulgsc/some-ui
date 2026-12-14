/**
 * When the gap deck comes (#3845): at a random moment, never sooner than the
 * policy's apart after it was last shown, up to its spread later (C2181);
 * and never as Clock opens: a moment that has come by then waits until the
 * face has shown the policy's settle (C2204, LT2), so what the owner opened
 * Clock to see, and a drag down to check again, land on the page.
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

/**
 * The moment to keep as Clock opens at `now`: a deck due by then waits the
 * policy's settle from the open; one not due yet keeps its moment.
 */
export const settledOnOpen = (
  next: Minute | null,
  now: Minute,
  policy: ClockPolicy
): Minute | null =>
  deckDue(next, now) ? now + policy.deck.settleMinutes : next
