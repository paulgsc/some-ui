import type { JobGoingOn } from "@job-desk/going-on"
import {
  goingOnFileName,
  goingOnFindings,
  parseJobGoingOn,
} from "@job-desk/going-on"
import { describe, expect, it } from "vitest"

const NEWS: JobGoingOn = {
  schema: "some-ui.job-going-on/1",
  id: "mail-18c2f0a9b3d4e5f9",
  fingerprint: "acme|data analyst|remote",
  on: "2026-12-07",
  sent: "2026-12-08T07:59:00Z",
}

const parse = (value: unknown): boolean =>
  parseJobGoingOn(JSON.stringify(value)).ok

describe("some-ui.job-going-on/1 (#4607)", () => {
  it.each([
    ["a word of the email", { ...NEWS, note: "We'd like to move ahead" }],
    [
      "an outcome, which something could wait on",
      { ...NEWS, outcome: "reply" },
    ],
    ["a company in place of an application", { ...NEWS, company: "Acme" }],
    ["no application at all", { ...NEWS, fingerprint: undefined }],
    ["no instant", { ...NEWS, sent: undefined }],
    ["an id no file can be named by", { ...NEWS, id: "mail/1" }],
    ["a fingerprint of one part", { ...NEWS, fingerprint: "acme" }],
    ["a day the calendar lacks", { ...NEWS, on: "2026-02-30" }],
    [
      "an instant in another zone",
      { ...NEWS, sent: "2026-12-07T10:22:10-08:00" },
    ],
  ])("refuses %s", (_, value) => {
    expect(parse(NEWS)).toBe(true)
    expect(parse(value)).toBe(false)
  })

  it("is ready under its own name, on the day it was sent in Pacific time", () => {
    const name = goingOnFileName(NEWS.id)
    expect(name).toBe("going-on-mail-18c2f0a9b3d4e5f9.json")
    expect(goingOnFindings(NEWS, name)).toEqual([])
    expect(
      goingOnFindings({ ...NEWS, on: "2026-12-08" }, `outcome-${NEWS.id}.json`)
    ).toEqual([
      `The file must be named ${name}.`,
      "on must be 2026-12-07, the day it was sent in Pacific time.",
    ])
  })
})
