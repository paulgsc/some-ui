import { readFileSync } from "node:fs"
import {
  MAIL_SCHEMAS,
  mailFileName,
  mailFindings,
  parseMailEvent,
} from "@job-desk/mail"
import { describe, expect, it } from "vitest"

const sample = (name: string): string =>
  readFileSync(new URL(`../${name}`, import.meta.url), "utf8")

describe("the family of jobs events read from mail", () => {
  it("names every member's schema", () => {
    expect(MAIL_SCHEMAS).toEqual([
      "some-ui.job-outcome/1",
      "some-ui.job-application/1",
      "some-ui.job-waiting/1",
      "some-ui.job-step/1",
      "some-ui.job-booking/1",
      "some-ui.job-going-on/1",
    ])
  })

  it.each([
    ["sample.outcome.json", "outcome-mail-18c2f0a9b3d4e5f6.json"],
    ["sample.application.json", "applied-mail-18c2f0a9b3d4e5f7.json"],
    ["sample.waiting.json", "waiting-mail-18c2f0a9b3d4e5f8.json"],
    ["sample.going-on.json", "going-on-mail-18c2f0a9b3d4e5f9.json"],
  ])("reads %s as its member, under its own name, ready", (file, name) => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    expect(mailFileName(parsed.value)).toBe(name)
    expect(mailFindings(parsed.value, name)).toEqual([])
  })

  it.each([
    "sample.outcome.json",
    "sample.application.json",
    "sample.waiting.json",
    "sample.going-on.json",
  ])("holds %s under an id that names no message to be wrong", (file) => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    // Its message would be held or trashed as one of its own (`./trash`).
    const event = { ...parsed.value, id: "on-mail-1" }
    expect(mailFindings(event, mailFileName(event))).toEqual([
      "The id must be mail- and the Gmail message's id, then -a2 to -a9.",
    ])
  })

  it("refuses a schema no member has", () => {
    expect(
      parseMailEvent(JSON.stringify({ schema: "some-ui.job-unknown/1" })).ok
    ).toBe(false)
  })

  it("holds a member under another member's name to be wrong", () => {
    const parsed = parseMailEvent(sample("sample.application.json"))
    if (!parsed.ok) throw new Error(parsed.problem)
    expect(
      mailFindings(parsed.value, "outcome-mail-18c2f0a9b3d4e5f7.json")
    ).toContain("The file must be named applied-mail-18c2f0a9b3d4e5f7.json.")
  })
})
