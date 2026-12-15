/**
 * Now's practice slot in the person's words (#3933, RD3a): every line, for
 * every reason and every practice, says what it is and never how Clock
 * works it out.
 */
import { describe, expect, it } from "vitest"

import { SEED_TREE } from "@/lib/clock/modes"
import type { NoOffer, PracticeOffer } from "@/lib/clock/offer"
import { OFFER_WORDS as W } from "@/lib/clock/offer-words"
import type { PracticeId } from "@/lib/clock/types"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

import { at } from "./world"

/** Clock's own terms, which the screen never says. */
const CLOCK_TERMS =
  /\b(said|offer\w*|window|stale|live|planned-hour|reported-stop|set-aside|affordance|visit|engage\w*)\b/i

const NONE: ReadonlyArray<NoOffer> = [
  "driving",
  "in-the-car",
  "under-way",
  "no-expected-end",
  "nothing-planned",
  "too-short",
  "set-aside",
]
const PRACTICES: ReadonlyArray<PracticeId> = [
  "topik",
  "rust-rounds",
  "interview",
]

const WED = 30
const planned = (practice: PracticeId): PracticeOffer => ({
  id: "a",
  practice,
  window: { from: at(WED, 18), until: at(WED, 19) },
  because: { k: "planned-hour" },
})
const stop = (practice: PracticeId): PracticeOffer => ({
  id: "b",
  practice,
  window: { from: at(WED, 12), until: at(WED, 12, 45) },
  because: { k: "reported-stop", task: "work/break" },
})
const offers: ReadonlyArray<PracticeOffer> = PRACTICES.flatMap((practice) => [
  planned(practice),
  stop(practice),
])

const lines = (): ReadonlyArray<string> => [
  ...NONE.map(W.none),
  ...offers.flatMap((o) => [
    W.why(o, o.window.from + 10, SEED_TREE),
    W.open(o.practice),
    W.setAside(o.practice),
    W.practice(o.practice),
  ]),
  W.optional,
  W.notNow,
]

describe("OW1: the slot speaks the person's terms", () => {
  it("never names Clock's machinery", () => {
    for (const line of lines()) {
      expect(line).not.toMatch(MACHINERY)
      expect(line).not.toMatch(CLOCK_TERMS)
    }
  })

  it("says how long is left, and until when", () => {
    expect(W.why(stop("topik"), at(WED, 12, 10), SEED_TREE)).toBe(
      "A break until about 12:45 PM, 35 min left."
    )
    expect(W.why(planned("topik"), at(WED, 18, 10), SEED_TREE)).toBe(
      "Planned until 7:00 PM, 50 min left."
    )
  })

  it("names the practice it opens", () => {
    expect(W.open("topik")).toBe("Open TOPIK")
  })
})
