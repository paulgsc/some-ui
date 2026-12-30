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
    ])
  })

  it.each([
    ["sample.outcome.json", "outcome-mail-18c2f0a9b3d4e5f6.json"],
    ["sample.application.json", "applied-mail-18c2f0a9b3d4e5f7.json"],
    ["sample.waiting.json", "waiting-mail-18c2f0a9b3d4e5f8.json"],
  ])("reads %s as its member, under its own name, ready", (file, name) => {
    const parsed = parseMailEvent(sample(file))
    if (!parsed.ok) throw new Error(parsed.problem)
    expect(mailFileName(parsed.value)).toBe(name)
    expect(mailFindings(parsed.value, name)).toEqual([])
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
