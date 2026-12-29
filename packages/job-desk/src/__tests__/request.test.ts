import { askId, messageOf } from "@job-desk/ask-id"
import type { JobBrief } from "@job-desk/brief"
import {
  appliedOf,
  briefFileName,
  briefFindings,
  contentCards,
  parseJobBrief,
  requestOf,
  stepOf,
} from "@job-desk/brief"
import { mailFileName, mailFindings } from "@job-desk/mail"
import type { Request } from "@job-desk/request"
import { excerptFindings } from "@job-desk/request"
import { sampleBrief, sampleRequests } from "@job-desk/sample"
import { describe, expect, it } from "vitest"

import inbox from "./fixtures/inbox.json"

const SAMPLES = sampleRequests()
/** What each fictional message says, by its name. */
const INBOX: Readonly<Record<string, string>> = inbox

const deckOf = (message: string): JobBrief => {
  const found = SAMPLES.find((s) => s.message === message)
  if (found === undefined) throw new Error(message)
  return found.brief
}
const asks = (message: string): Request => {
  const request = requestOf(deckOf(message))
  if (request === null) throw new Error("a /4 deck")
  return request
}
/** M04's deck with its request changed. */
const worksheetWith = (part: Record<string, unknown>): unknown => {
  const deck = deckOf("M04")
  const [request, ...rest] = deck.cards
  return { ...deck, cards: [{ ...request, ...part }, ...rest] }
}
const read = (value: unknown): ReturnType<typeof parseJobBrief> =>
  parseJobBrief(JSON.stringify(value))
const findings = (value: unknown): ReadonlyArray<string> => {
  const parsed = read(value)
  if (!parsed.ok) throw new Error(parsed.problem)
  return briefFindings(parsed.value, briefFileName(parsed.value.outcomeId))
}

const PACIFIC = "America/Los_Angeles"

describe("some-ui.job-brief/4, the exact request (#4550)", () => {
  it("has a sample for each named message, every one ready to put", () => {
    expect(SAMPLES.map((s) => s.message)).toEqual([
      "M04",
      "M05",
      "M06",
      "M08",
      "M09",
      "M10",
      "M12",
      "M13",
      "two clauses, one asks",
      "two asks",
      "two asks",
    ])
    for (const { event, brief } of SAMPLES) {
      expect(mailFindings(event, mailFileName(event))).toEqual([])
      expect(findings(brief)).toEqual([])
      expect(brief.outcomeId).toBe(event.id)
    }
    expect(new Set(SAMPLES.map((s) => s.event.id)).size).toBe(SAMPLES.length)
  })

  it("shares nothing between two assessments but what neither email says", () => {
    const { kind: a, card: _a, ...worksheet } = asks("M04")
    const { kind: b, card: _b, ...larch } = asks("M12")
    expect([a, b]).toEqual(["assessment", "assessment"])
    const said = (r: Omit<Request, "kind" | "card">): ReadonlyArray<unknown> =>
      Object.entries(r).filter(([, v]) => v !== null)
    const shared = said(worksheet).filter((fact) =>
      said(larch).some((f) => JSON.stringify(f) === JSON.stringify(fact))
    )
    expect(shared).toEqual([])
    // Larch's email says nothing of AI help, attempts or a page: not known.
    expect(larch).toMatchObject({ ai: null, attempts: null, page: null })
    expect(worksheet).toMatchObject({ ai: "disclose", attempts: 3 })
  })

  it("tells the day to answer by from when it happens", () => {
    expect(asks("M05")).toMatchObject({
      replyBy: { day: "2026-12-30", time: "17:00", zone: PACIFIC },
      happens: {
        is: "offered",
        times: [
          { day: "2026-12-30", time: "10:30", zone: PACIFIC },
          { day: "2026-12-30", time: "14:00", zone: PACIFIC },
          { day: "2026-12-31", time: "09:00", zone: PACIFIC },
        ],
      },
    })
    // A day with no time says so; one with no day at all is null.
    expect(asks("two clauses, one asks").replyBy).toEqual({
      day: "2027-01-03",
      time: null,
      zone: null,
    })
    expect(asks("M06")).toMatchObject({ replyBy: null, happens: null })
  })

  it("keeps none of the employer's words, nor any fact, for a board's notice", () => {
    const { page, message, kind, card, attachments, ...facts } = asks("M13")
    expect([kind, card, attachments]).toEqual(["reply", "step", []])
    expect(Object.values(facts).every((v) => v === null)).toBe(true)
    expect([page, message]).toEqual([
      "https://messages.indeed.com/",
      "https://mail.google.com/mail/#all/18f0000000000013",
    ])
    expect(findings(worksheetWith({ excerpt: null }))).toEqual([
      expect.stringContaining("leave its facts null"),
    ])
  })

  it("quotes each email word for word, but for its line breaks", () => {
    for (const { message, brief } of SAMPLES) {
      const text: string | undefined = INBOX[message]
      if (text === undefined) throw new Error(message)
      expect([
        message,
        excerptFindings(requestOf(brief)?.excerpt ?? null, text),
      ]).toEqual([message, []])
    }
    const finds = (excerpt: string, text: string): number =>
      excerptFindings(excerpt, text).length
    expect(finds("by Jan 3", "Send it by \r\n  Jan 3.")).toBe(0)
    // Reworded, joined from two places, or with a break left in it.
    expect(finds("by January 3", "Send it by Jan 3.")).toBe(1)
    expect(finds("Send by Jan 3", "Send it by Jan 3.")).toBe(1)
    expect(finds("by Jan  3", "Send it by Jan 3.")).toBe(1)
  })

  it("says where they meet when the email does", () => {
    expect(SAMPLES.flatMap((s) => requestOf(s.brief)?.place ?? [])).toEqual([
      "Davis office",
    ])
  })

  it("names the ask it takes the place of, never itself", () => {
    expect(asks("M09").replaces).toBe("mail-18f0000000000001")
    expect(
      findings(worksheetWith({ replaces: deckOf("M04").outcomeId }))
    ).toHaveLength(1)
  })

  it("reads as a step and its cards wherever an earlier version does", () => {
    // The day to answer by, their page first, then the reply ready to send.
    expect(stepOf(deckOf("M04"))).toEqual({
      kind: "assessment",
      by: "2027-01-02",
      minutes: null,
      act: {
        via: "link",
        url: "https://worksheets.tallgrass-freight.example/start",
      },
    })
    expect(stepOf(deckOf("M12")).act).toMatchObject({
      via: "reply",
      to: "recruitment@larch-data.example",
    })
    // An address with nothing ready to send is no act.
    expect(stepOf(deckOf("M08")).act).toBeNull()
    // The day it is set for, when they name no day to answer by; never one offered.
    const at = { day: "2026-12-30", time: null, zone: null }
    const dated = (happens: unknown): string | null => {
      const parsed = read(worksheetWith({ replyBy: null, happens }))
      if (!parsed.ok) throw new Error(parsed.problem)
      return stepOf(parsed.value).by
    }
    expect(dated({ is: "set", at })).toBe("2026-12-30")
    expect(dated({ is: "offered", times: [at] })).toBeNull()
    expect(contentCards(deckOf("M04"))).toEqual(contentCards(sampleBrief()))
    expect(appliedOf(deckOf("M05"))).toMatchObject({ pay: "$125–155k" })
    expect([requestOf(sampleBrief()), appliedOf(sampleBrief())]).toEqual([
      null,
      null,
    ])
  })

  it.each([
    [
      "a zone with no time",
      { replyBy: { day: "2027-01-02", time: null, zone: PACIFIC } },
    ],
    [
      "a time off the clock",
      { replyBy: { day: "2027-01-02", time: "24:00", zone: null } },
    ],
    ["no time offered", { happens: { is: "offered", times: [] } }],
    ["an excerpt past its length", { excerpt: "a".repeat(301) }],
    ["an excerpt of two lines", { excerpt: "Please\nsend" }],
    [
      "a link that opens no Gmail message",
      { message: "https://mail.example/1" },
    ],
    ["a page over http", { page: "http://assess.example" }],
    ["a rule on AI it doesn't know", { ai: "unknown" }],
    ["/3's one day", { by: "2027-01-02" }],
  ])("refuses %s", (_, part) => {
    expect(read(worksheetWith(part)).ok).toBe(false)
    expect(read(worksheetWith({})).ok).toBe(true)
  })

  it("finds a zone no calendar knows, wherever the time stands", () => {
    const at = { day: "2027-01-02", time: "17:00", zone: "Pacific" }
    for (const part of [
      { replyBy: at },
      { happens: { is: "set", at } },
      { happens: { is: "offered", times: [at] } },
    ]) {
      expect(findings(worksheetWith(part))).toEqual([
        expect.stringContaining("Pacific is no time zone"),
      ])
    }
  })
})

describe("an ask's id", () => {
  it("is the message's for its first, and gives the message back for each", () => {
    expect([1, 2, 9].map((n) => askId("18f0a", n))).toEqual([
      "mail-18f0a",
      "mail-18f0a-a2",
      "mail-18f0a-a9",
    ])
    for (const n of [1, 2, 9])
      expect(messageOf(askId("18f0a", n))).toBe("18f0a")
    for (const id of [
      "p-1",
      "mail-",
      "mail-18f0a-a1",
      "mail-18f0a-a10",
      "step-mail-18f0a",
    ])
      expect(messageOf(id)).toBeNull()
  })
})
