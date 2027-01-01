import type { Draft } from "@job-desk/draft"
import { draftFindings, jobNamesIn } from "@job-desk/draft"
import { describe, expect, it } from "vitest"

const INDEX = {
  schema: "some-ui.routine-index/1",
  routine: "jobs",
  picked: [
    "pinewell|senior platform engineer|remote",
    "scale|product design|remote",
    "파인웰 코리아|개발자 리드|서울",
    "ibm research|analyst|remote",
    "ebay motors|analyst|remote",
  ],
  queue: {
    open: [{ company: "Northgate Robotics, Inc.", title: "Engineer" }],
  },
  applications: [{ asks: [{ company: "Æther & Sons" }] }],
}
const note = {
  ref: "jobs:pick:2026-10-21:tid-7f2a",
  heard:
    "So when I open the card the list jumps back to the top, and I hate that.",
}
const findings = (
  body: string,
  over: Partial<Draft> = {},
  said = note
): ReadonlyArray<string> =>
  draftFindings({ title: "A title", body, ...over }, said, jobNamesIn(INDEX))
const findingsOf = (...args: Parameters<typeof findings>): string =>
  findings(...args)
    .map((one) =>
      ["words of the note", "a company", "a job", "an id"]
        .filter((what) => one.includes(what))
        .join()
    )
    .join(" + ")
const WORDS = "words of the note"

describe("a draft of a public issue from a note I said", () => {
  it("passes in the run's own words", () => {
    expect(
      findings(
        "Opening a card loses the place in the list. It should stay where it was."
      )
    ).toEqual([])
  })

  it.each([
    [
      "five of them in a row",
      "They said the list jumps back to, often.",
      WORDS,
    ],
    ["across lines, marks and case", "- The LIST\n- jumps, back: TO", WORDS],
    ["four in a row", "The list jumps back. A card.", ""],
  ])("repeats no words of mine: %s", (_, body, found) => {
    expect(findingsOf(body)).toBe(found)
  })

  it("in the title too, and says where, never what", () => {
    expect(
      findings("Body.", { title: "On a phone the list jumps back to" })
    ).toEqual([
      "title, from word 4: these are words of the note, in a row. Say it in your own.",
    ])
  })

  it("holds a short note to its whole, and Korean to three words", () => {
    const short = { ...note, heard: "Dark mode!" }
    expect(findingsOf("dark mode", {}, short)).toBe(WORDS)
    expect(findingsOf("Add a dark mode to the phone.", {}, short)).toBe("")
    const fired = { ...note, heard: "I got sacked" }
    expect(findingsOf("They said I got sacked, so.", {}, fired)).toBe(WORDS)
    const korean = { ...note, heard: "목록이 자꾸 위로 올라가서 싫어요" }
    expect(findingsOf("It says 자꾸 위로 올라가서 here", {}, korean)).toBe(
      WORDS
    )
    expect(findingsOf("자꾸 위로 가요", {}, korean)).toBe("")
  })

  it.each([
    ["the Pinewell card", "a company"],
    ["Pinewell’s card, and the Pinewells", "a company"],
    ["a PINEWELL card", "a company"],
    ["the Northgate Robotics card", "a company"],
    ["the northgate robotics card", "a company"],
    ["the Northgate card", "a company"],
    ["the card of Æther and Sons", "a company"],
    ["파인웰의 카드", "a company"],
    ["the pinewell card", "a company"],
    ["the pinewell.com page", "a company"],
    ["Let the text scale", "a company"],
    ["Pinewell의 카드", "a company"],
    ["a northgate to the north", ""],
    ["the IBM card", "a company"],
    ["the eBay card", "a company"],
    ["what Ibm is", ""],
    ["the Senior Platform Engineer pick", "a job"],
    ["a senior platform engineer pick", "a job"],
    ["the product design should be even", ""],
    ["the Product Design pick", "a job"],
    ["an engineer's view", ""],
    ["the pick tid-7f2a", "an id"],
  ])("names nothing of my Jobs record: %s", (body, found) => {
    expect(findingsOf(body)).toBe(found)
  })

  it("says nothing it found", () => {
    const found = findings(`At ${note.ref}, Pinewell: the list jumps back to`)
    expect(found).toHaveLength(3)
    expect(JSON.stringify(found)).not.toMatch(/pinewell|jumps|tid-/i)
  })
})
