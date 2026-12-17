import { readFileSync } from "node:fs"
import { BOARD_MESSAGES, BOARDS } from "@job-desk/application"
import type { JobOutcome } from "@job-desk/outcome"
import {
  BOARD_NOTICE_NOTES,
  MAX_OUTCOME_NOTE,
  noticeBoardOf,
  OUTCOME_NOTES,
  outcomeFileName,
  outcomeFindings,
  parseJobOutcome,
} from "@job-desk/outcome"
import type { Parsed } from "@job-desk/shared"
import { describe, expect, it } from "vitest"

const OUTCOME: JobOutcome = {
  schema: "some-ui.job-outcome/1",
  id: "mail-18c2f0a9b3d4e5f6",
  fingerprint: "acme|backend engineer|remote",
  outcome: "rejected",
  on: "2026-12-07",
  sent: "2026-12-07T18:22:10Z",
  note: "A rejection by email",
}

const parse = (value: unknown): Parsed<JobOutcome> =>
  parseJobOutcome(JSON.stringify(value))

describe("some-ui.job-outcome/1", () => {
  it("takes an outcome read from a reply", () => {
    expect(parse(OUTCOME)).toEqual({ ok: true, value: OUTCOME })
  })

  it("takes an empty note and one at the cap", () => {
    expect(parse({ ...OUTCOME, note: "" }).ok).toBe(true)
    expect(parse({ ...OUTCOME, note: "a".repeat(MAX_OUTCOME_NOTE) }).ok).toBe(
      true
    )
  })

  it.each([
    ["another key, such as the email's text", { ...OUTCOME, body: "Dear" }],
    [
      "an outcome the record has no word for",
      { ...OUTCOME, outcome: "ghosted" },
    ],
    [
      "a note past the cap",
      { ...OUTCOME, note: "a".repeat(MAX_OUTCOME_NOTE + 1) },
    ],
    ["an id home would not hold", { ...OUTCOME, id: "mail 1" }],
    [
      "a fingerprint of fewer than three parts",
      { ...OUTCOME, fingerprint: "acme" },
    ],
    ["a day that is no day", { ...OUTCOME, on: "2026-12-32" }],
    [
      "a sent time with an offset",
      { ...OUTCOME, sent: "2026-12-07T10:22:10-08:00" },
    ],
    [
      "an instant past the month's end",
      { ...OUTCOME, sent: "2026-02-30T00:00:00Z" },
    ],
    ["hour 24", { ...OUTCOME, sent: "2026-12-07T24:00:00Z" }],
    ["another schema", { ...OUTCOME, schema: "some-ui.job-outcome/2" }],
  ])("refuses %s", (_, value) => {
    expect(parse(value).ok).toBe(false)
  })

  it("takes the sample the mailbox's tests put", () => {
    const sample = readFileSync(
      new URL("../sample.outcome.json", import.meta.url),
      "utf8"
    )
    expect(parseJobOutcome(sample)).toEqual({ ok: true, value: OUTCOME })
  })

  it("names the file for its id", () => {
    expect(outcomeFileName(OUTCOME.id)).toBe(
      "outcome-mail-18c2f0a9b3d4e5f6.json"
    )
  })

  it("finds nothing wrong with the sample under its own name", () => {
    expect(outcomeFindings(OUTCOME, outcomeFileName(OUTCOME.id))).toEqual([])
  })

  it("finds a wrong name, a note of its own, a day off the sent instant, and a silence", () => {
    expect(
      outcomeFindings(
        {
          ...OUTCOME,
          outcome: "no-reply-30d",
          note: "Sorry, we went another way",
          // 07:59 UTC on Dec 8 is still Dec 7 in Pacific time.
          sent: "2026-12-08T07:59:00Z",
          on: "2026-12-08",
        },
        "outcome-other.json"
      )
    ).toEqual([
      `The file must be named ${outcomeFileName(OUTCOME.id)}.`,
      "An email can't say no reply came: leave it to the phone.",
      `The note must be ${JSON.stringify(OUTCOME_NOTES["no-reply-30d"])}.`,
      "on must be 2026-12-07, the day it was sent in Pacific time.",
    ])
  })
})

describe("a board's message notice (JM1, C2235)", () => {
  const reply: JobOutcome = {
    ...OUTCOME,
    outcome: "reply",
    note: OUTCOME_NOTES.reply,
  }
  const name = outcomeFileName(OUTCOME.id)

  it("takes a reply with its own note or a board's notice note", () => {
    expect(outcomeFindings(reply, name)).toEqual([])
    for (const note of Object.values(BOARD_NOTICE_NOTES)) {
      expect(outcomeFindings({ ...reply, note }, name)).toEqual([])
    }
  })

  it("takes a board's notice note for a reply alone", () => {
    const indeed = BOARD_NOTICE_NOTES.indeed ?? ""
    expect(
      outcomeFindings({ ...OUTCOME, outcome: "interview", note: indeed }, name)
    ).toEqual([`The note must be ${JSON.stringify(OUTCOME_NOTES.interview)}.`])
    expect(
      outcomeFindings(
        { ...reply, note: "A message on Dice that waits on you" },
        name
      )
    ).toHaveLength(1)
  })

  it("names the board by its note, exactly", () => {
    expect(noticeBoardOf("A message on Indeed that waits on you")).toBe(
      "indeed"
    )
    expect(noticeBoardOf("A message on LinkedIn that waits on you")).toBe(
      "linkedin"
    )
    // A board's line equal to an outcome's own note would make the mail
    // pass's step 7 trash a person's reply (JM1).
    for (const note of Object.values(OUTCOME_NOTES)) {
      expect(noticeBoardOf(note)).toBeUndefined()
    }
    expect(
      noticeBoardOf("a message on indeed that waits on you")
    ).toBeUndefined()
    expect(noticeBoardOf("")).toBeUndefined()
  })
})

// noticeBoardOf picks the first board whose line matches: each board's line
// must be its own, or one board's replies would wear another's badge (C2235).
// The lines are pinned word for word above: notices already kept carry them,
// and the pass's step 7 finds those to trash by them (C2435, JM1).
describe("BOARD_NOTICE_NOTES", () => {
  it("gives every board a line of its own, and finds each by its line", () => {
    const lines = Object.entries(BOARD_NOTICE_NOTES)
    expect(new Set(lines.map(([, line]) => line)).size).toBe(lines.length)
    for (const [board, line] of lines) expect(noticeBoardOf(line)).toBe(board)
  })

  it("gives every board with a line a messages page, where its deck sends me (JM1)", () => {
    for (const board of BOARDS) {
      if (BOARD_NOTICE_NOTES[board] === undefined) continue
      expect(BOARD_MESSAGES[board]).toMatch(/^https:\/\//)
    }
  })
})
