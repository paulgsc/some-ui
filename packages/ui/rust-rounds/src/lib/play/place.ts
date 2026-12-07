/**
 * Where on a card the owner is, as ENGAGE's places name it (CLK14;
 * `@some-ui/engagement`'s pipeline `rust-rounds`, affordance `card`): a
 * pure read of the session's state, which the runtime (`./runtime`) tells
 * ENGAGE's places runtime after each step.
 *
 * - **Saying it** (`say-it`) while a take is under way on the card on
 *   screen, or once the card holds a kept note: a card is entered with none
 *   (`enter`), so a note it holds was said on this visit to it. Letting the
 *   note go leaves the card none, and it reads as reading again.
 * - **Reading it** (`read`) on the card otherwise: the program and what
 *   rustc did are there from the start.
 * - **No place** on any other screen (the menu, the desk step, the tutor's
 *   page).
 */
import type { PlayState } from "./machine"
import { lineOf } from "./machine"

/** A card's places, as the engagement registry lists them. */
export type CardPlace = "read" | "say-it"

/** The card's place in `state`, or null when no card is on screen. */
export function cardPlace(state: PlayState): CardPlace | null {
  const { screen, place, taking } = state
  if (screen.kind !== "card" || place === null) return null
  const saying =
    place.visit.note !== null || taking?.line === lineOf(place.visit)
  return saying ? "say-it" : "read"
}
