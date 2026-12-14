import { readFileSync } from "node:fs"
import type { JobApplication } from "@job-desk/application"
import {
  applicationFileName,
  applicationFindings,
  APPLIED_NOTE,
  BOARD_MESSAGES,
  MAX_APPLIED_PART,
  NOT_STATED,
  parseJobApplication,
} from "@job-desk/application"
import type { Parsed } from "@job-desk/shared"
import { describe, expect, it } from "vitest"

const APPLICATION: JobApplication = {
  schema: "some-ui.job-application/1",
  id: "mail-18c2f0a9b3d4e5f7",
  fingerprint: "acme|data analyst|remote",
  company: "Acme",
  title: "Data Analyst",
  location: "Remote",
  board: "indeed",
  on: "2026-12-07",
  sent: "2026-12-07T18:22:10Z",
  note: APPLIED_NOTE,
}

const parse = (value: unknown): Parsed<JobApplication> =>
  parseJobApplication(JSON.stringify(value))

describe("some-ui.job-application/1", () => {
  it("takes an application read from a confirmation", () => {
    expect(parse(APPLICATION)).toEqual({ ok: true, value: APPLICATION })
  })

  // A hiring system's "Thank you for applying to Acme" names no role: the
  // application is kept with the role and the place not stated (MAIL.md step
  // 3), and its fingerprint is the company's with both parts not stated.
  it("fingerprints a role-less application by its company alone", () => {
    const roleless: JobApplication = {
      ...APPLICATION,
      fingerprint: "acme|not stated|not stated",
      title: NOT_STATED,
      location: NOT_STATED,
      board: "greenhouse",
    }
    expect(parse(roleless)).toEqual({ ok: true, value: roleless })
    expect(
      applicationFindings(roleless, applicationFileName(roleless.id))
    ).toEqual([])
  })

  it.each([
    ["another key, such as the email's text", { ...APPLICATION, body: "Hi" }],
    ["a board off the list", { ...APPLICATION, board: "monster" }],
    ["a note of its own", { ...APPLICATION, note: "Applied via Indeed" }],
    ["a blank company", { ...APPLICATION, company: "  " }],
    ["a title with space at its end", { ...APPLICATION, title: "Analyst " }],
    ["a control character", { ...APPLICATION, title: "Data\tAnalyst" }],
    ["U+0085 at an edge", { ...APPLICATION, company: "Acme\u0085" }],
    [
      "a title past the cap",
      { ...APPLICATION, title: "a".repeat(MAX_APPLIED_PART + 1) },
    ],
    ["an id home would not hold", { ...APPLICATION, id: "mail 1" }],
    [
      "a sent time with an offset",
      { ...APPLICATION, sent: "2026-12-07T10:22:10-08:00" },
    ],
    ["another schema", { ...APPLICATION, schema: "some-ui.job-outcome/1" }],
  ])("refuses %s", (_, value) => {
    expect(parse(value).ok).toBe(false)
  })

  // Home and the Worker count the 200 in code points. zod's `.max` must count
  // them too: if it counted UTF-16 units, home would record a part the phone's
  // strict decode refuses, and every read of home's record would fail.
  it("counts a part's 200 in code points, as home and the Worker do", () => {
    expect(
      parse({ ...APPLICATION, company: "\u{1F600}".repeat(MAX_APPLIED_PART) })
        .ok
    ).toBe(true)
    expect(
      parse({
        ...APPLICATION,
        company: "\u{1F600}".repeat(MAX_APPLIED_PART + 1),
      }).ok
    ).toBe(false)
  })

  it("takes U+FEFF at an edge, as the Worker and home do (it is no White_Space)", () => {
    expect(parse({ ...APPLICATION, company: "\uFEFFAcme" }).ok).toBe(true)
  })

  it("takes the sample the mailbox's tests put", () => {
    const sample = readFileSync(
      new URL("../sample.application.json", import.meta.url),
      "utf8"
    )
    expect(parseJobApplication(sample)).toEqual({
      ok: true,
      value: APPLICATION,
    })
  })

  it("names the file for its id, apart from a reply's", () => {
    expect(applicationFileName(APPLICATION.id)).toBe(
      "applied-mail-18c2f0a9b3d4e5f7.json"
    )
  })

  it("finds nothing wrong with the sample under its own name", () => {
    expect(
      applicationFindings(APPLICATION, applicationFileName(APPLICATION.id))
    ).toEqual([])
  })

  it("finds a wrong name, a fingerprint not its posting's, and a day off the sent instant", () => {
    expect(
      applicationFindings(
        {
          ...APPLICATION,
          fingerprint: "acme|data analyst|new york",
          // 07:59 UTC on Dec 8 is still Dec 7 in Pacific time.
          sent: "2026-12-08T07:59:00Z",
          on: "2026-12-08",
        },
        "outcome-mail-18c2f0a9b3d4e5f7.json"
      )
    ).toEqual([
      `The file must be named ${applicationFileName(APPLICATION.id)}.`,
      'The fingerprint must be "acme|data analyst|remote".',
      "on must be 2026-12-07, the day it was sent in Pacific time.",
    ])
  })
})

// A deck links a board's messages page as it is written here (C2232): it
// must be a plain https address, with nothing a token or tracking could hide in.
describe("BOARD_MESSAGES", () => {
  it.each(Object.entries(BOARD_MESSAGES))(
    "%s is a plain https page",
    (_, url) => {
      const parsed = new URL(url)
      expect(parsed.protocol).toBe("https:")
      expect(parsed.search + parsed.hash).toBe("")
      expect(url.length).toBeLessThan(64)
    }
  )
})
