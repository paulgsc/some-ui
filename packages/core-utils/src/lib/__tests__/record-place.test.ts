/** Where a record is (#4348): every word of home's, by whether this phone has it. */
import type { HomeWord, Keeps } from "@core-utils/lib/record-place"
import {
  overstays,
  PLACE_WORDS,
  placeOf,
  PLACES,
  placeSaid,
  placeWhy,
} from "@core-utils/lib/record-place"
import { describe, expect, it } from "vitest"

const SINCE = "2026-12-24T09:00:00Z"
const WORDS: ReadonlyArray<HomeWord> = [
  { says: "has", since: SINCE },
  { says: "has", since: null },
  { says: "lost" },
  { says: "going" },
  { says: "not-yet", until: "paired" },
  { says: "not-yet", until: "sent" },
  { says: "not-yet", until: "left" },
  { says: "not-yet", until: "newer-home" },
  { says: "not-yet", until: null },
  { says: "refused", because: "it's longer than home keeps." },
  { says: "refused", because: null },
  { says: "unread" },
]
const KEEPS: ReadonlyArray<Keeps | null> = [
  "leaving",
  "noted",
  "drive",
  "unsure",
  "every",
  null,
]
const EVERY = WORDS.flatMap((word) =>
  [true, false, null].flatMap((here) =>
    KEEPS.map((keeps) => ({
      word,
      here,
      place: placeOf(word, here, () => keeps),
    }))
  )
)

describe("where a record is", () => {
  it.each([
    ["has", false, "home"],
    ["has", true, "both"],
    ["lost", true, "phone"],
    ["lost", false, "gone"],
    ["going", true, "phone"],
    ["going", false, "sent"],
    ["not-yet", true, "phone"],
    ["not-yet", false, "sent"],
    ["refused", true, "phone"],
    ["refused", false, "sent"],
    ["unread", true, "checking"],
    ["unread", false, "checking"],
  ] as const)("home says %s, here %s: %s", (says, here, at) => {
    const places = EVERY.filter(
      (each) => each.word.says === says && each.here === here
    )
    expect(places.length).toBeGreaterThan(0)
    expect(new Set(places.map(({ place }) => place.at))).toEqual(new Set([at]))
  })

  it("is checking while this phone's own store isn't open, whatever home says", () => {
    for (const { here, place } of EVERY)
      if (here === null) expect(place).toEqual({ at: "checking" })
  })

  it("says it is on this phone, or not, only as it is", () => {
    for (const { here, place } of EVERY) {
      if (place.at === "both" || place.at === "phone") expect(here).toBe(true)
      if (["home", "sent", "gone"].includes(place.at)) expect(here).toBe(false)
    }
  })

  it("asks for the rule that keeps a copy only of one home has, here", () => {
    for (const word of WORDS)
      for (const here of [true, false, null]) {
        let asked = false
        placeOf(word, here, () => {
          asked = true
          return "leaving"
        })
        expect(asked).toBe(word.says === "has" && here === true)
      }
  })

  it("counts a copy no rule keeps, and no other", () => {
    expect(
      EVERY.filter(({ place }) => overstays(place)).every(
        ({ word, here }) => word.says === "has" && here === true
      )
    ).toBe(true)
    expect(
      overstays(placeOf({ says: "has", since: null }, true, () => null))
    ).toBe(true)
    expect(
      overstays(placeOf({ says: "has", since: null }, true, () => "leaving"))
    ).toBe(false)
  })

  it("has words of its own for each place, and a reason for all but Checking and one waiting on nothing known", () => {
    expect(new Set(Object.values(PLACE_WORDS)).size).toBe(PLACES.length)
    for (const { place } of EVERY) {
      expect(placeSaid(place)).toBe(PLACE_WORDS[place.at])
      const unsaid =
        place.at === "checking" ||
        (place.at === "phone" &&
          place.why.says === "not-yet" &&
          place.why.until === null)
      expect(placeWhy(place) === null).toBe(unsaid)
    }
  })

  it("says why first, then since when home has it, where a screen has words for a time", () => {
    const when = (iso: string): string => iso.slice(0, 10)
    const said = (since: string | null, here: boolean): string | null =>
      placeWhy(
        placeOf({ says: "has", since }, here, () => "leaving"),
        when
      )
    expect(said(SINCE, false)).toMatch(/network\. On home since 2026-12-24\.$/)
    expect(said(SINCE, true)).toMatch(/soon\. On home since 2026-12-24\.$/)
    expect(said(null, false)).not.toMatch(/since/)
  })

  it("gives home's own reason for one it didn't take", () => {
    expect(
      placeWhy(
        placeOf(
          { says: "refused", because: "it's too long." },
          true,
          () => null
        )
      )
    ).toBe("Home didn't take it, because it's too long.")
  })
})
