import { readFileSync } from "node:fs"
import type { JobOutcome } from "@job-desk/outcome"
import {
  MAX_OUTCOME_NOTE,
  outcomeFileName,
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
  note: "A rejection after the application",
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
})
