import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import { conversationProblems } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

import { REAL_CODE_FROM } from "@rust-rounds/lib/formats/week-id"

import { openingOfWeek, STANDING_OPENING } from "."

describe("the standing opening (#3269, C737)", () => {
  const BEFORE = "2026-w52"

  it.each([BEFORE, REAL_CODE_FROM])(
    "holds to a conversation opening's words, as week %s carries it",
    (id) => {
      expect(
        conversationProblems(openingOfWeek(id).exchanges, "opening.exchanges")
      ).toEqual([])
    }
  )

  it("goes into a /2 week as it stands, and the week reads", () => {
    const week = {
      ...TALLOWBROOK_WEEK_FILE,
      opening: openingOfWeek(REAL_CODE_FROM),
    }
    expect(readWeek(week)).toEqual({ ok: true, week })
    expect(week.opening).toEqual(STANDING_OPENING)
    expect(week.opening).not.toBe(STANDING_OPENING)
  })

  // C2544: each week's words are true of it, so the second version, of a
  // week on the owner's own code, starts with the first such week.
  it(`opens a week from ${REAL_CODE_FROM} on version 2, and one before on version 1`, () => {
    expect(openingOfWeek(REAL_CODE_FROM).version).toBe(2)
    expect(openingOfWeek("2027-w01").version).toBe(2)
    const before = openingOfWeek(BEFORE)
    expect(before.version).toBe(1)
    expect(before.exchanges.map(({ script }) => script).join("\n")).toMatch(
      /a company I make up/
    )
    expect(
      STANDING_OPENING.exchanges.map(({ script }) => script).join("\n")
    ).not.toMatch(/compan/)
  })
})
