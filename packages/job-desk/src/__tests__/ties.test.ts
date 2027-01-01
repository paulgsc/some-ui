import type { JobTies } from "@job-desk/ties"
import { parseJobTies, tiesFindings } from "@job-desk/ties"
import { describe, expect, it } from "vitest"

const TIES: JobTies = {
  schema: "some-ui.job-ties/1",
  id: "ties-18c2f0a9b3d4e5fa",
  on: "2026-12-07",
  sent: "2026-12-08T07:59:00Z",
  role: "Data Analyst",
  cleaned: 1,
  sender: { site: "4f2a9c01d7be3386", isLikeName: true },
  ties: [{ is: "thread", code: "0b7d52e19ac4f863" }],
}
const NAME = "ties-18c2f0a9b3d4e5fa.json"

const parse = (value: unknown): boolean =>
  parseJobTies(JSON.stringify(value)).ok

describe("some-ui.job-ties/1 (#4720)", () => {
  it("takes one that ties nothing", () => {
    expect(parse({ ...TIES, role: null, sender: null, ties: [] })).toBe(true)
  })

  it.each([
    ["a sender's address", { ...TIES, from: "sam@acme.example" }],
    [
      "a domain in place of its code",
      { ...TIES, sender: { site: "acme.example", isLikeName: true } },
    ],
    [
      "a link in place of its code",
      { ...TIES, ties: [{ is: "link", code: "https://cal.example/sam" }] },
    ],
    [
      "a link beside its code",
      {
        ...TIES,
        ties: [
          { is: "link", code: "0b7d52e19ac4f863", url: "https://x.example" },
        ],
      },
    ],
    ["a whole hash", { ...TIES, ties: [{ is: "link", code: "a".repeat(64) }] }],
    [
      "a kind of tie there is not",
      { ...TIES, ties: [{ is: "subject", code: "0b7d52e19ac4f863" }] },
    ],
    ["another way of cleaning", { ...TIES, cleaned: 2 }],
    ["what the email said of me", { ...TIES, outcome: "rejected" }],
    ["a job's name over two lines", { ...TIES, role: "Data\nAnalyst" }],
    [
      "more ties than an email gives",
      {
        ...TIES,
        ties: Array.from({ length: 13 }, (_, i) => ({
          is: "link",
          code: i.toString(16).padStart(16, "0"),
        })),
      },
    ],
  ])("refuses %s", (_, value) => {
    expect(parse(TIES)).toBe(true)
    expect(parse(value)).toBe(false)
  })

  it("is ready under its own message's name, each tie once, on its day", () => {
    expect(tiesFindings(TIES, NAME)).toEqual([])
    expect(
      tiesFindings(
        { ...TIES, on: "2026-12-08", ties: [...TIES.ties, ...TIES.ties] },
        "ties-other.json"
      )
    ).toEqual([
      `The file must be named ${NAME}.`,
      "Each tie is there once.",
      "on must be 2026-12-07, the day it was sent in Pacific time.",
    ])
    for (const id of ["ties-mail-18c2f0", "ties-18c2f0-a2", "mail-18c2f0"])
      expect(tiesFindings({ ...TIES, id }, `${id}.json`)).toEqual([
        "The id must be ties- and the Gmail message's id.",
      ])
    expect(
      tiesFindings({ ...TIES, role: "See drive.google.com/x" }, NAME)
    ).toHaveLength(1)
  })
})
