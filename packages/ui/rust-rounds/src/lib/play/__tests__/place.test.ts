/**
 * A card's place (CLK14, `../place`), read off the session's own states as
 * the runtime reaches them: reading it, saying it while a take is under way
 * or once a note is kept, and no place off the card.
 */
import type { PlayState } from "@rust-rounds/lib/play/machine"
import { lineOf } from "@rust-rounds/lib/play/machine"
import { cardPlace } from "@rust-rounds/lib/play/place"
import { createRustRounds } from "@rust-rounds/lib/play/runtime"
import { describe, expect, it } from "vitest"

import { testPorts } from "./ports"

/** The worked example's first card on screen, as Continue puts it there. */
function onCard(): PlayState {
  const runtime = createRustRounds(testPorts())
  runtime.dispatch({ type: "continue" })
  return runtime.getSnapshot()
}

describe("CLP2: a card's place is what was done on it", () => {
  it("is reading a card on which nothing was said", () => {
    expect(cardPlace(onCard())).toBe("read")
  })

  it("is saying it while a take is under way on that card", () => {
    const state = onCard()
    if (state.place === null) throw new Error("no card on screen")
    const since = Date.parse("2026-10-30T19:00:00Z")
    expect(
      cardPlace({
        ...state,
        taking: { line: lineOf(state.place.visit), since },
      })
    ).toBe("say-it")
    // A take an earlier opening left on another card is not this card's.
    expect(
      cardPlace({
        ...state,
        taking: { line: lineOf({ round: "other-01", card: "a" }), since },
      })
    ).toBe("read")
  })

  it("is saying it once the card holds a kept note, and reading again once it is let go", () => {
    const state = onCard()
    if (state.place === null) throw new Error("no card on screen")
    const noted: PlayState = {
      ...state,
      place: {
        ...state.place,
        visit: { ...state.place.visit, note: "take-1" },
      },
    }
    expect(cardPlace(noted)).toBe("say-it")
    expect(cardPlace(state)).toBe("read")
  })

  it.each(["menu", "desk"] as const)("is no place on the %s", (kind) => {
    expect(cardPlace({ ...onCard(), screen: { kind } })).toBeNull()
  })

  it("is no place on the tutor's page", () => {
    expect(
      cardPlace({
        ...onCard(),
        screen: { kind: "tutor", reply: "", answer: null },
      })
    ).toBeNull()
  })
})
