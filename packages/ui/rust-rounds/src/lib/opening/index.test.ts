import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import { conversationProblems } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

import { REAL_CODE_FROM } from "@rust-rounds/lib/formats/week-id"

import { openingOfWeek, STANDING_OPENING } from "."

describe("the standing opening (#3269, C737)", () => {
  const BEFORE = "2026-w52"

  it.each([BEFORE, REAL_CODE_FROM, "2027-w01"])(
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
      opening: openingOfWeek("2027-w01"),
    }
    expect(readWeek(week)).toEqual({ ok: true, week })
    expect(week.opening).toEqual(STANDING_OPENING)
    expect(week.opening).not.toBe(STANDING_OPENING)
  })

  // C2544, C3070: each week's words are true of it, so a version starts
  // with the first week it is true of, and the one before it stays as it was.
  it("opens each week on the version true of it", () => {
    const words = (id: string): string =>
      openingOfWeek(id)
        .exchanges.map(({ script }) => script)
        .join("\n")
    expect(
      [BEFORE, REAL_CODE_FROM, "2027-w01", "2027-w02"].map(
        (id) => openingOfWeek(id).version
      )
    ).toEqual([1, 2, 3, 3])
    expect(words(BEFORE)).toMatch(/a company I make up/)
    expect(words(REAL_CODE_FROM)).not.toMatch(/compan/)
    expect(words(REAL_CODE_FROM)).toMatch(/a small Rust program/)
    expect(words(REAL_CODE_FROM)).not.toMatch(/TypeScript/)
  })

  it("says in version 3 the three lines the owner approved, and version 2's others", () => {
    const lines = (id: string): Array<string> =>
      openingOfWeek(id).exchanges.flatMap(({ ask, script }) => [
        ask,
        ...script.split("\n"),
      ])
    const before = lines(REAL_CODE_FROM)
    const after = lines("2027-w01")
    expect(after).toHaveLength(before.length)
    expect(after.filter((line, i) => line !== before[i])).toEqual([
      "Rust Rounds is a few small programs I work through every week, in Rust or TypeScript.",
      "looking at a piece of code, seeing what it costs,",
      "If you write code, you might take away an idea,",
    ])
  })
})
