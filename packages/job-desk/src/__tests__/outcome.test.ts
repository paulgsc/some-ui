import { readFileSync } from "node:fs"
import type { JobOutcome } from "@job-desk/outcome"
import {
  MAX_OUTCOME_NOTE,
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
