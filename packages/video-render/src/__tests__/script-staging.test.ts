import {
  foldChapters,
  pointedWord,
  stageScript,
  type ScriptChapter,
  type ScriptLine,
} from "@video-render/script-staging"
import { describe, expect, it } from "vitest"

const CARD = { kind: "key" }
const chapter = (name: string): ScriptChapter => ({ chapter: name, sub: "why" })
const said = (
  n: number,
  who: ScriptLine["who"],
  more: Partial<ScriptLine> = {}
): ScriptLine => ({ n, who, said: "One two three.", ...more })

const staged = (
  ...rows: ReadonlyArray<ScriptLine | ScriptChapter>
): ReturnType<typeof stageScript> => {
  const { turns, chapters } = foldChapters(rows)
  return stageScript(turns, chapters, true)
}

describe("stageScript: a script read as a play before it is voiced (C2966)", () => {
  it("puts a chapter's card on the line that opens it, past an introduction, and on none of a chapter of introductions", () => {
    const s = staged(
      chapter("One"),
      said(1, "mo", { said: undefined }),
      chapter("Two"),
      said(2, "tb"),
      said(3, "tb"),
      chapter("Three"),
      said(4, "tb")
    )
    expect(s.chapterTurns).toEqual([null, "t003", "t004"])
    expect(s.lines.map((l) => l.shows)).toEqual([false, false, true, true])
    expect(s.problems).toEqual([])
  })

  it("refuses a line with both its chapter's card and its own", () => {
    const why =
      "its chapter's card is on this line: move its own card to another"
    expect(
      staged(
        chapter("One"),
        said(1, "tb"),
        said(2, "tb", { card: CARD }),
        chapter("Two"),
        said(3, "tb", { card: CARD })
      ).problems
    ).toEqual([`t002: ${why}`, `t003: ${why}`])
  })

  it("refuses a point on a word the line doesn't say, as far as its words are known", () => {
    const point = (on: string): Partial<ScriptLine> => ({
      point: { x: 0.5, y: 0.5, on },
    })
    expect(
      staged(
        said(1, "tb"),
        said(2, "tb", { card: CARD, ...point("Two") }),
        said(3, "tb", point("four")),
        said(4, "mo", { said: undefined }),
        said(5, "mo", { said: undefined, card: CARD, ...point("four") }),
        said(6, "mo", { said: undefined, shown: "Six.", ...point("four") })
      ).problems
    ).toEqual([
      't003: it points on "four", a word it doesn\'t say',
      't006: it points on "four", a word it doesn\'t say',
    ])
  })
})

describe("pointedWord: the word a line points on", () => {
  const words = "In 2025, it broke; in 2026 it held.".split(" ")
  it.each([
    [undefined, 0],
    ["2026", 5],
    ["Broke", 3],
    ["it's", -1],
    ["…", -1],
  ])("finds %s at %i", (on, at) => {
    expect(pointedWord(words, on)).toBe(at)
  })
})
