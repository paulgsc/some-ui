/**
 * A card's place (CLK14, `../place`), read off the session's own states as
 * the runtime reaches them: reading it, saying it once a take was under way
 * on it in this view, and no place off the card.
 */
import type { PlayState } from "@rust-rounds/lib/play/machine"
import { lineOf } from "@rust-rounds/lib/play/machine"
import type { CardView } from "@rust-rounds/lib/play/place"
import { cardPlace, viewCard } from "@rust-rounds/lib/play/place"
import { createRustRounds } from "@rust-rounds/lib/play/runtime"
import { describe, expect, it } from "vitest"

import { testPorts } from "./ports"

/** The worked example's first card on screen, as Continue puts it there. */
function onCard(): PlayState {
  const runtime = createRustRounds(testPorts())
  runtime.dispatch({ type: "continue" })
  return runtime.getSnapshot()
}

const SINCE = Date.parse("2026-10-30T19:00:00Z")

/** The places of a view stepped through `states`, one ms apart from `SINCE`, from none. */
function placesOf(
  states: ReadonlyArray<PlayState>
): Array<ReturnType<typeof cardPlace>> {
  let view: CardView = null
  return states.map((state, at) => {
    view = viewCard(state, view, SINCE + at)
    return cardPlace(view)
  })
}

describe("CLP2: a card's place is what was done on it in this view", () => {
  const state = onCard()
  if (state.place === null) throw new Error("no card on screen")
  const line = lineOf(state.place.visit)
  const taking: PlayState = { ...state, taking: { line, since: SINCE } }
  const noted: PlayState = {
    ...state,
    place: { ...state.place, visit: { ...state.place.visit, note: "take-1" } },
  }

  it("is reading a card on which nothing was said", () => {
    expect(placesOf([state])).toEqual(["read"])
  })

  it("is saying it once a take is under way on it, for the rest of the view", () => {
    expect(placesOf([state, taking, noted, state])).toEqual([
      "read",
      "say-it",
      "say-it",
      "say-it",
    ])
  })

  it("a take started before the view began is an earlier view's, though still running", () => {
    const earlier: PlayState = {
      ...state,
      taking: { line, since: SINCE - 1 },
    }
    expect(placesOf([earlier, earlier])).toEqual(["read", "read"])
  })

  it("a take an earlier opening left on another card is not this card's", () => {
    expect(
      placesOf([
        {
          ...state,
          taking: {
            line: lineOf({ round: "other-01", card: "a" }),
            since: SINCE,
          },
        },
      ])
    ).toEqual(["read"])
  })

  it("a note the card held when the view began was said before it: reopened, or back by Continue, it is read", () => {
    expect(placesOf([noted])).toEqual(["read"])
    expect(
      placesOf([taking, { ...state, screen: { kind: "desk" } }, noted])
    ).toEqual(["say-it", null, "read"])
  })

  it.each(["menu", "desk"] as const)("is no place on the %s", (kind) => {
    expect(placesOf([{ ...state, screen: { kind } }])).toEqual([null])
  })

  it("is no place on the tutor's page", () => {
    expect(
      placesOf([
        { ...state, screen: { kind: "tutor", reply: "", answer: null } },
      ])
    ).toEqual([null])
  })
})
