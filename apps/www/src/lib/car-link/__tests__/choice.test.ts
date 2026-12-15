/**
 * Choosing the car's Bluetooth (#3907): what is chosen stays as it was until
 * a choice is kept, and a failure says so in the owner's words.
 */
import { describe, expect, it } from "vitest"

import type { Choice, ChoiceEvent } from "@/lib/car-link/choice"
import { CHOICE_START, stepChoice } from "@/lib/car-link/choice"

const RADIO = { id: "00:11:22:33:44:55", name: "Car radio" }
const BUDS = { id: "66:77:88:99:AA:BB", name: "Earbuds" }

const run = (
  events: ReadonlyArray<ChoiceEvent>,
  from: Choice = CHOICE_START
): Choice => events.reduce(stepChoice, from)

describe("choosing the car's Bluetooth", () => {
  it("reads, lists, and keeps the one picked", () => {
    expect(
      run([
        { type: "read", chosen: null },
        { type: "pick" },
        { type: "allowed" },
        { type: "listed", devices: [RADIO, BUDS] },
        { type: "choose", device: RADIO },
        { type: "saved" },
      ])
    ).toEqual({ at: "shown", chosen: RADIO, problem: null })
  })

  it("stops sensing straight from what is shown", () => {
    expect(
      run([
        { type: "read", chosen: RADIO },
        { type: "choose", device: null },
        { type: "saved" },
      ])
    ).toEqual({ at: "shown", chosen: null, problem: null })
  })

  it("a refused list keeps what was chosen, and says why", () => {
    expect(
      run([
        { type: "read", chosen: RADIO },
        { type: "pick" },
        { type: "failed", problem: "denied" },
      ])
    ).toEqual({ at: "shown", chosen: RADIO, problem: "denied" })
  })

  it("a failed save keeps what was chosen", () => {
    expect(
      run([
        { type: "read", chosen: RADIO },
        { type: "pick" },
        { type: "allowed" },
        { type: "listed", devices: [RADIO, BUDS] },
        { type: "choose", device: BUDS },
        { type: "failed", problem: "failed" },
      ])
    ).toEqual({ at: "shown", chosen: RADIO, problem: "failed" })
  })

  it("not now goes back with nothing changed", () => {
    expect(
      run([
        { type: "read", chosen: RADIO },
        { type: "pick" },
        { type: "allowed" },
        { type: "listed", devices: [BUDS] },
        { type: "cancel" },
      ])
    ).toEqual({ at: "shown", chosen: RADIO, problem: null })
  })

  it("not now lets go of asking and of listing too", () => {
    const asking = run([{ type: "read", chosen: RADIO }, { type: "pick" }])
    expect(asking.at).toBe("asking")
    const listing = stepChoice(asking, { type: "allowed" })
    expect(listing.at).toBe("listing")
    for (const waiting of [asking, listing]) {
      expect(stepChoice(waiting, { type: "cancel" })).toEqual({
        at: "shown",
        chosen: RADIO,
        problem: null,
      })
    }
  })

  it("a late answer for a step already left changes nothing", () => {
    const shown = run([{ type: "read", chosen: RADIO }])
    expect(stepChoice(shown, { type: "allowed" })).toBe(shown)
    expect(stepChoice(shown, { type: "listed", devices: [BUDS] })).toBe(shown)
    expect(stepChoice(shown, { type: "saved" })).toBe(shown)
    expect(stepChoice(shown, { type: "choose", device: BUDS })).toBe(shown)
  })
})
