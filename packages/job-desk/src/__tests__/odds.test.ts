/**
 * The odds rubric (ROUTINE.md §5): each factor alone, the edges of its
 * bands, the bounds, and the sample digest's own scores.
 */
import { oddsOf, oddsOfFile, type OddsFacts } from "@job-desk/odds"
import { LOCATIONS } from "@job-desk/policy"
import { sampleDigest } from "@job-desk/sample"
import { describe, expect, it } from "vitest"

const TODAY = "2026-12-22"

/** Ten days old, elsewhere, asking nothing: the start, unmoved. */
const PLAIN: OddsFacts = {
  id: "a",
  requiredYears: null,
  postedOn: "2026-12-12",
  location: null,
  csDegreeRequired: false,
}

const score = (facts: Partial<OddsFacts>): number | null =>
  oddsOf({ ...PLAIN, ...facts }, TODAY).odds

describe("oddsOf", () => {
  it("starts at 0.5", () => {
    expect(oddsOf(PLAIN, TODAY)).toEqual({
      id: "a",
      odds: 0.5,
      oddsWhy: "10 days old",
    })
  })

  it.each([
    ["2026-12-23", 0.6],
    ["2026-12-22", 0.6],
    ["2026-12-15", 0.6],
    ["2026-12-14", 0.5],
    ["2026-12-08", 0.5],
    ["2026-12-07", 0.4],
    ["2026-11-22", 0.4],
    ["2026-11-21", null],
    [null, 0.5],
  ])("posted %s gives %s", (postedOn, odds) => {
    expect(score({ postedOn })).toBe(odds)
  })

  it.each([
    [0, 0.5],
    [2, 0.5],
    [3, 0.4],
    [4, 0.3],
  ])("%s required years give %s", (requiredYears, odds) => {
    expect(score({ requiredYears })).toBe(odds)
  })

  it("adds the place for every one of LOCATIONS, and nothing without one", () => {
    for (const location of LOCATIONS) expect(score({ location })).toBe(0.55)
  })

  it("takes a required degree off", () => {
    expect(score({ csDegreeRequired: true })).toBe(0.4)
  })

  it("adds the factors up to two places, and names each one that moved it", () => {
    expect(
      oddsOf(
        {
          id: "b",
          requiredYears: 4,
          postedOn: "2026-12-01",
          location: "Remote",
          csDegreeRequired: true,
        },
        TODAY
      )
    ).toEqual({
      id: "b",
      odds: 0.15,
      oddsWhy:
        "21 days old · remote · asks 4+ years · requires a computer-science degree",
    })
  })

  it("never goes under its floor", () => {
    expect(score({ requiredYears: 12 })).toBe(0.02)
  })

  it("gives the sample digest's picks the odds they carry", () => {
    const digest = sampleDigest()
    expect(digest.picks.length).toBeGreaterThan(0)
    for (const { id, posting, scores } of digest.picks) {
      const facts = {
        ...PLAIN,
        id,
        postedOn: posting.postedOn,
        location: posting.location,
      }
      expect(oddsOf(facts, digest.day).odds).toBe(scores.odds)
    }
  })
})

describe("oddsOfFile", () => {
  it("scores each entry in order", () => {
    const scored = oddsOfFile(
      JSON.stringify([PLAIN, { ...PLAIN, id: "b", location: "Oakland, CA" }]),
      TODAY
    )
    expect(scored.ok && scored.value.map(({ id, odds }) => [id, odds])).toEqual(
      [
        ["a", 0.5],
        ["b", 0.55],
      ]
    )
  })

  it.each([
    ["a list with no such day", PLAIN, "2026-02-30"],
    ["a place outside LOCATIONS", { ...PLAIN, location: "Austin, TX" }],
    ["a misnamed fact", { ...PLAIN, years: 4 }],
    ["a fact left out", { ...PLAIN, csDegreeRequired: undefined }],
  ])("refuses %s", (_, facts, today = TODAY) => {
    expect(oddsOfFile(JSON.stringify([facts]), today).ok).toBe(false)
  })
})
