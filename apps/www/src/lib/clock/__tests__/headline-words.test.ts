/**
 * The foyer's Clock headline in the person's words (#3942): every line,
 * for every kind of headline and nudge, says what is going on and never how
 * Clock reads it.
 */
import { describe, expect, it } from "vitest"

import type { Headline, Nudge } from "@/lib/clock/headline"
import { HEADLINE_WORDS as W } from "@/lib/clock/headline-words"
import { SEED_TREE } from "@/lib/clock/modes"
import type { PracticeId } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

import { at, said } from "./world"

/** Clock's own terms, which the screen never says. */
const CLOCK_TERMS =
  /\b(said|says|observed|fold\w*|check-?in|cell|basis|stale|live)\b/i

const SOURCES: ReadonlyArray<Source> = [
  "said",
  "recorded",
  "timesheet",
  "corrected",
  "shift",
  "schedule",
  "event",
  "alarm",
  "guess",
  "planned",
  "skipped",
  "not-said",
]
const PRACTICES: ReadonlyArray<PracticeId> = [
  "topik",
  "rust-rounds",
  "interview",
]

const headlines: ReadonlyArray<Headline> = [
  ...SOURCES.map((source): Headline => ({
    k: "doing",
    what: "Studying",
    since: at(2, 9, 5),
    source,
  })),
  { k: "guess", task: "home/wake/in-bed" },
  { k: "guess", task: "car" },
  { k: "last", checkIn: said({ from: at(2, 7), kind: "leisure" }) },
  { k: "nothing" },
]

const nudges: ReadonlyArray<Nudge | null> = [
  null,
  ...PRACTICES.flatMap((practice) => [
    { practice, now: true, at: at(2, 16) },
    { practice, now: false, at: at(2, 16) },
  ]),
]

const lines = (): Array<string> => [
  W.label,
  W.now(at(2, 9, 42)),
  ...headlines.flatMap((h) => Object.values(W.lines(h, SEED_TREE))),
  ...nudges.map((n) => W.nudge(n)),
  ...nudges.flatMap((n) => (n === null ? [] : [W.open(n)])),
]

describe("HW1: the headline speaks in the person's terms", () => {
  it("never names Clock's machinery or its own terms", () => {
    for (const line of lines()) {
      expect(line).not.toMatch(MACHINERY)
      expect(line).not.toMatch(CLOCK_TERMS)
    }
  })

  it("a reported entry is said as reported, a guess as a guess", () => {
    expect(
      W.lines(
        {
          k: "doing",
          what: "Studying",
          since: at(2, 9, 5),
          source: "said",
        },
        SEED_TREE
      )
    ).toEqual({ what: "Studying", how: "Since 9:05 AM · Reported" })
    expect(
      W.lines({ k: "guess", task: "home/wake/in-bed" }, SEED_TREE).how
    ).toBe("Clock's guess · not saved")
    expect(W.lines({ k: "nothing" }, SEED_TREE).what).toBe(
      "Nothing reported yet"
    )
  })

  it("the nudge names the practice and when, or that none is left today", () => {
    expect(W.nudge({ practice: "topik", now: true, at: at(2, 16) })).toMatch(
      /is planned now$/
    )
    expect(W.nudge({ practice: "topik", now: false, at: at(2, 16) })).toMatch(
      /at 4:00 PM$/
    )
    expect(W.nudge(null)).toBe("Nothing else planned today")
  })

  it("every line fits a phone with the sample names (longer names are cut on screen)", () => {
    for (const line of lines()) expect(line.length).toBeLessThanOrEqual(48)
  })
})
