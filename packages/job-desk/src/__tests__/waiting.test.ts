import { BOARD_NOTICE_NOTES } from "@job-desk/outcome"
import type { JobWaiting } from "@job-desk/waiting"
import {
  parseJobWaiting,
  waitingFileName,
  waitingFindings,
} from "@job-desk/waiting"
import { describe, expect, it } from "vitest"

const WAITING: JobWaiting = {
  schema: "some-ui.job-waiting/1",
  id: "mail-18c2f0a9b3d4e5f8",
  company: "Acme",
  outcome: "interview",
  on: "2026-12-07",
  sent: "2026-12-07T18:22:10Z",
  note: "An interview asked for by email",
}

const parse = (value: unknown): boolean =>
  parseJobWaiting(JSON.stringify(value)).ok

describe("some-ui.job-waiting/1", () => {
  it("takes a reply that waits and names only its company", () => {
    expect(parse(WAITING)).toBe(true)
  })

  it.each([
    ["a rejection, which is never put in front of the owner", "rejected"],
    ["a viewed, which asks nothing", "viewed"],
    ["a silence, which mail can't say", "no-reply-30d"],
  ])("refuses %s", (_, outcome) => {
    expect(parse({ ...WAITING, outcome })).toBe(false)
  })

  it.each([
    ["a title the pass would be guessing", { ...WAITING, title: "Analyst" }],
    ["a fingerprint", { ...WAITING, fingerprint: "acme|analyst|remote" }],
    ["a blank company", { ...WAITING, company: "" }],
    ["a note past the cap", { ...WAITING, note: "a".repeat(201) }],
  ])("refuses %s", (_, value) => {
    expect(parse(value)).toBe(false)
  })

  // Home and the Worker count the note's 200 in code points. zod's `.max`
  // must too: counting UTF-16 units, job-desk would refuse a note of 101 to
  // 200 emoji that the Worker and home take, and the copies would disagree.
  it("counts a note's 200 in code points, as home and the Worker do", () => {
    expect(parse({ ...WAITING, note: "\u{1F600}".repeat(200) })).toBe(true)
    expect(parse({ ...WAITING, note: "\u{1F600}".repeat(201) })).toBe(false)
  })

  it("takes a board's notice note on a reply that waits, and on no other outcome (C2235)", () => {
    const linkedin = BOARD_NOTICE_NOTES.linkedin ?? ""
    const name = waitingFileName(WAITING.id)
    expect(
      waitingFindings({ ...WAITING, outcome: "reply", note: linkedin }, name)
    ).toEqual([])
    expect(waitingFindings({ ...WAITING, note: linkedin }, name)).toEqual([
      'The note must be "An interview asked for by email".',
    ])
  })

  it("finds a wrong name, a note of its own, and a day off the sent instant", () => {
    expect(
      waitingFindings(
        {
          ...WAITING,
          note: "Book a time with Sam",
          sent: "2026-12-08T07:59:00Z",
          on: "2026-12-08",
        },
        "outcome-mail-18c2f0a9b3d4e5f8.json"
      )
    ).toEqual([
      `The file must be named ${waitingFileName(WAITING.id)}.`,
      'The note must be "An interview asked for by email".',
      "on must be 2026-12-07, the day it was sent in Pacific time.",
    ])
  })
})
