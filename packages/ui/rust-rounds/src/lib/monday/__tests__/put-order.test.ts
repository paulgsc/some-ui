/** What goes into `brief` first, and what a refusal holds back. */
import { heldBack, inPutOrder } from "@rust-rounds/lib/monday/put-order"
import { describe, expect, it } from "vitest"

const WEEK = "rust-week-2026-w47.json"
const ESSAY = "rust-essay-2026-w46.json"
const ANSWER = "rust-answer-20261118T195500000Z.json"
const OTHER = "rust-answer-20261118T195500001Z.json"

describe("putting the run's files", () => {
  it("puts a week first and an ask's answer last", () => {
    expect(
      inPutOrder([{ name: ANSWER }, { name: ESSAY }, { name: WEEK }])
    ).toEqual([{ name: WEEK }, { name: ESSAY }, { name: ANSWER }])
  })

  it("holds an answer back once a week or an essay was refused, and nothing else", () => {
    for (const refused of [WEEK, ESSAY]) {
      expect(heldBack(ANSWER, [refused])).toBe(true)
      expect(heldBack(ESSAY, [refused])).toBe(false)
    }
    expect(heldBack(ANSWER, [])).toBe(false)
    // Another ask's answer, refused, is no reason to leave this one unput.
    expect(heldBack(ANSWER, [OTHER])).toBe(false)
  })
})
