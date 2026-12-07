/**
 * Where on a card the owner is, as ENGAGE's places name it (CLK14;
 * `@some-ui/engagement`'s pipeline `rust-rounds`, affordance `card`): a
 * pure read of the session's state and of the card's view so far, which
 * the runtime (`./runtime`) steps and tells ENGAGE's places runtime after
 * each step.
 *
 * - **A view of a card** runs while that card stays on screen. Leaving it
 *   for the menu, the desk step or the tutor's page ends it, and so does
 *   the screen going: coming back, by Continue or by reopening Rust Rounds,
 *   starts a new one.
 * - **Saying it** (`say-it`) once a take is started on the card in this
 *   view, and for the rest of the view: something was said on it. A note
 *   the card already held when the view began, or a take started before
 *   it and still running, was said on an earlier one.
 * - **Reading it** (`read`) on the card otherwise: the program and what
 *   rustc did are there from the start.
 * - **No place** on any other screen.
 */
import type { PlayState } from "./machine"
import { lineOf } from "./machine"

/** A card's places, as the engagement registry lists them. */
export type CardPlace = "read" | "say-it"

/**
 * The card in view, by its line; when the view began (ms); and whether
 * anything was said on it since. Null off a card.
 */
export type CardView = {
  readonly line: string
  readonly from: number
  readonly said: boolean
} | null

/** The view after `state` at `at` (ms), from the view `before` it (null when the view starts now). */
export function viewCard(
  state: PlayState,
  before: CardView,
  at: number
): CardView {
  const { screen, place, taking } = state
  if (screen.kind !== "card" || place === null) return null
  const line = lineOf(place.visit)
  const from = before?.line === line ? before.from : at
  const startedHere = taking?.line === line && taking.since >= from
  const said = (before?.line === line && before.said) || startedHere
  return { line, from, said }
}

/** The place a view is at, or null when no card is on screen. */
export const cardPlace = (view: CardView): CardPlace | null =>
  view === null ? null : view.said ? "say-it" : "read"
