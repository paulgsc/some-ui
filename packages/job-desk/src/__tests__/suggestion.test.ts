import type { JobSuggestion } from "@job-desk/suggestion"
import {
  parseJobSuggestion,
  suggestionFileName,
  suggestionFindings,
} from "@job-desk/suggestion"
import { describe, expect, it } from "vitest"

import cases from "./fixtures/suggestions.json"

const JOB: JobSuggestion = {
  schema: "some-ui.job-suggestion/1",
  id: "mail-18c2f0a9b3d4e5fa-a2",
  company: "Quill Harbor",
  title: "Platform Engineer",
  location: "Not stated",
  pay: null,
  board: "indeed",
  on: "2026-12-07",
  sent: "2026-12-08T07:59:00Z",
}

const parse = (value: unknown): boolean =>
  parseJobSuggestion(JSON.stringify(value)).ok

describe("some-ui.job-suggestion/1 (#4721)", () => {
  // The mailbox's tests put the same table, so the two can't drift.
  it.each(cases.takes)("takes %j", (part) => {
    expect(parse({ ...JOB, ...part })).toBe(true)
  })
  it.each(cases.refuses)("refuses %j", (part) => {
    expect(parse({ ...JOB, ...part })).toBe(false)
  })
  it.each(Object.keys(JOB))("refuses one with no %s", (key) => {
    expect(parse({ ...JOB, [key]: undefined })).toBe(false)
  })

  it("is ready under its own name, on the day it was sent in Pacific time", () => {
    const name = suggestionFileName(JOB.id)
    expect(name).toBe("suggestion-mail-18c2f0a9b3d4e5fa-a2.json")
    expect(suggestionFindings(JOB, name)).toEqual([])
    expect(
      suggestionFindings({ ...JOB, on: "2026-12-08" }, "suggestion.json")
    ).toHaveLength(2)
  })
})
