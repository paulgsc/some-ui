import { messageOf } from "@job-desk/ask-id"
import type { JobBrief } from "@job-desk/brief"
import {
  againstMessage,
  appliedOf,
  briefFileName,
  briefFindings,
  contentCards,
  parseJobBrief,
  requestOf,
  stepOf,
} from "@job-desk/brief"
import { excerptFindings } from "@job-desk/from-mail"
import { mailFileName, mailFindings } from "@job-desk/mail"
import type { Request } from "@job-desk/request"
import { sampleBrief, sampleRequests } from "@job-desk/sample"
import { ownDay } from "@job-desk/when"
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
      replyBy: { day: "2026-12-30", time: "17:00", until: null, zone: PACIFIC },
      happens: {
        is: "offered",
        times: [
          { day: "2026-12-30", time: "10:30", until: null, zone: PACIFIC },
          { day: "2026-12-30", time: "14:00", until: null, zone: PACIFIC },
          { day: "2026-12-31", time: "09:00", until: null, zone: PACIFIC },
        ],
      },
    })
    // A day with no time says so; one with no day at all is null.
    expect(asks("two clauses, one asks").replyBy).toEqual({
      day: "2027-01-03",
      time: null,
      until: null,
      zone: null,
    })
    expect(asks("M06")).toMatchObject({ replyBy: null, happens: null })
  })

  it("keeps none of the employer's words, nor any fact, for a board's notice", () => {
    const { page, message, kind, card, attachments, ...facts } = asks("M13")
    expect([kind, card, attachments]).toEqual(["reply", "step", []])
    expect(Object.values(facts).every((v) => v === null)).toBe(true)
    expect([page, message]).toEqual(["https://messages.indeed.com/", null])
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
    // And none is put unchecked; a deck that quotes nothing needs no text.
    const text = INBOX["M04"] ?? ""
    expect(againstMessage(deckOf("M04"), text)).toEqual([])
    expect(againstMessage(deckOf("M04"), null)).toHaveLength(1)
    expect(againstMessage(deckOf("M04"), INBOX["M05"] ?? "")).toHaveLength(1)
    expect(againstMessage(deckOf("M13"), null)).toEqual([])
    expect(againstMessage(sampleBrief(), null)).toEqual([])
    const finds = (excerpt: string, text: string): number =>
      excerptFindings(excerpt, text).length
    expect(finds("by Jan 3", "Send it by \r\n  Jan 3.")).toBe(0)
    // Whole words, wherever it stands; a line break alone is read as a space.
    expect(finds("by Jan 3", "Send it by Jan 31.")).toBe(1)
    expect(finds("end it", "Send it.")).toBe(1)
    expect(finds("by Jan 3", "Not by Jan 31, by Jan 3")).toBe(0)
    for (const [cut, text] of [
      ["You can", "You can't use AI."],
      ["You can", "You can’t use AI."],
      ["t use AI", "You can't use AI."],
      ["pays $1", "pays $1,500"],
      ["500 a week", "pays $1,500 a week"],
      ["at 3", "at 3:30"],
      ["by 10", "by 10/12/2026"],
      ["12/2026", "by 10/12/2026"],
      ["by 2026-12", "by 2026-12-30"],
      ["pay 3", "pay 3–5 days"],
      ["5 days", "pay 3–5 days"],
      ["pay 3", "pay 3—5 days"],
      ["pay 3", "pay 3−5 days"],
      ["500 a day", "pay 1’500 a day"],
      ["You can", "You canʼt use AI."],
      ["t use AI", "You can`t use AI."],
      ["You can", "You can‘t use AI."],
      ["t use AI", "You can´t use AI."],
      ["cafe", "cafe\u0301"],
    ] as const) {
      expect([cut, finds(cut, text)]).toEqual([cut, 1])
    }
    expect(finds("at 3", "Call at 3, or at 4.")).toBe(0)
    expect(finds("the team", "the 'the team' page")).toBe(0)
    expect(finds("by Jan 3", "Send it by  Jan 3.")).toBe(1)
    // Reworded, joined from two places, or with a break left in it.
    expect(finds("by January 3", "Send it by Jan 3.")).toBe(1)
    expect(finds("Send by Jan 3", "Send it by Jan 3.")).toBe(1)
    expect(finds("by Jan  3", "Send it by Jan 3.")).toBe(1)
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
      on: "2027-01-02",
      until: "2027-01-02",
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
    // The day it is set for, when they name no day to answer by, or the last one offered.
    const at = { day: "2026-12-30", time: null, until: null, zone: null }
    const dated = (
      happens: unknown,
      replyBy: unknown = null,
      kind = "interview"
    ): ReadonlyArray<string | null> => {
      const parsed = read(worksheetWith({ replyBy, happens, kind }))
      if (!parsed.ok) throw new Error(parsed.problem)
      const { by, on, until } = stepOf(parsed.value)
      return [by, on, until]
    }
    const [set, wed] = [{ is: "set", at }, "2026-12-30"]
    expect(dated(set)).toEqual([wed, wed, wed])
    const tue = "2026-12-29"
    const offered = { is: "offered", times: [at, { ...at, day: tue }] }
    // A day only offered is none it happens on.
    expect(dated(offered)).toEqual([wed, null, wed])
    expect(dated(null)).toEqual([null, null, null])
    // To answer by Tuesday what is set for Wednesday: Wednesday can still be.
    const byTue = { ...at, day: tue }
    expect(dated(set, byTue)).toEqual([tue, wed, wed])
    expect(dated(offered, byTue)).toEqual([tue, null, tue])
    expect(dated(null, byTue)).toEqual([tue, null, tue])
    expect(dated(null, byTue, "assessment")).toEqual([tue, tue, tue])
    expect(dated(offered, null, "assessment")).toEqual([wed, null, wed])
    expect(dated(set, null, "assessment")).toEqual([wed, wed, wed])
    expect(dated(set, { ...at, day: "2027-01-02" })).toEqual([
      "2027-01-02",
      wed,
      "2027-01-02",
    ])
    // Their page over a reply, and the day to answer by over the day it's set.
    const both = read(
      worksheetWith({
        happens: { is: "set", at },
        reply: { to: "a@b.example", ready: { subject: "Re: x", body: "y" } },
      })
    )
    if (!both.ok) throw new Error(both.problem)
    expect(stepOf(both.value)).toMatchObject({
      by: "2027-01-02",
      act: { via: "link" },
    })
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
      {
        replyBy: { day: "2027-01-02", time: null, until: null, zone: PACIFIC },
      },
    ],
    [
      "a time off the clock",
      {
        replyBy: { day: "2027-01-02", time: "24:00", until: null, zone: null },
      },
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
    ["a page with a space before it", { page: " https://a.example/x" }],
    ["a page broken over a line", { page: "https://a.example/x\ny" }],
    ["a page with one slash", { page: "https:/a.example" }],
    ["work past a hundred hours", { minutes: 6001 }],
    ["an address that is none", { reply: { to: "a b", ready: null } }],
    ["a replaced ask that is no id", { replaces: "a b" }],
    ["/3's one day", { by: "2027-01-02" }],
  ])("refuses %s", (_, part) => {
    expect(read(worksheetWith(part)).ok).toBe(false)
    expect(read(worksheetWith({})).ok).toBe(true)
  })

  it("falls due on my own day, whatever zone the email names", () => {
    const by = (zone: string | null, time: string | null): string | null => {
      const parsed = read(
        worksheetWith({
          replyBy: { day: "2027-01-06", time, until: null, zone },
        })
      )
      if (!parsed.ok) throw new Error(parsed.problem)
      return stepOf(parsed.value).by
    }
    expect(by("Asia/Seoul", "09:00")).toBe("2027-01-05")
    expect(by("Asia/Seoul", "17:00")).toBe("2027-01-06")
    expect(by("America/New_York", "02:59")).toBe("2027-01-05")
    expect(by("America/New_York", "03:00")).toBe("2027-01-06")
    expect(by("Pacific/Honolulu", "23:00")).toBe("2027-01-07")
    expect(by(PACIFIC, "23:59")).toBe("2027-01-06")
    // With no zone or time to go by, or none known, the day it names.
    expect([
      by(null, "09:00"),
      by(null, null),
      by("Nowhere/Here", "09:00"),
    ]).toEqual(["2027-01-06", "2027-01-06", "2027-01-06"])
  })

  it("keeps my day across a change of clocks", () => {
    const own = (day: string, time: string, zone: string): string =>
      ownDay({ day, time, until: null, zone })
    // Los Angeles springs forward on 2027-03-14, London on 2027-03-28.
    expect(own("2027-03-14", "03:30", PACIFIC)).toBe("2027-03-14")
    expect(own("2027-03-14", "23:30", PACIFIC)).toBe("2027-03-14")
    expect(own("2027-03-28", "08:30", "Europe/London")).toBe("2027-03-28")
    expect(own("2027-03-28", "07:30", "Europe/London")).toBe("2027-03-27")
    expect(own("2027-11-07", "00:30", PACIFIC)).toBe("2027-11-07")
    expect(own("2027-03-14", "03:00", "America/New_York")).toBe("2027-03-13")
    // An hour Chicago skips, then one it has twice: the earlier instant of each.
    expect(own("2027-03-14", "02:30", "America/Chicago")).toBe("2027-03-13")
    expect(own("2027-11-07", "01:30", "America/Chicago")).toBe("2027-11-06")
  })

  it("falls due on my own day of when it happens, with no day to answer by", () => {
    const by = (happens: unknown): string | null => {
      const parsed = read(worksheetWith({ replyBy: null, happens }))
      if (!parsed.ok) throw new Error(parsed.problem)
      return stepOf(parsed.value).by
    }
    const seoul = (day: string): unknown => ({
      day,
      time: "09:00",
      until: null,
      zone: "Asia/Seoul",
    })
    expect(by({ is: "set", at: seoul("2027-01-06") })).toBe("2027-01-05")
    expect(
      by({ is: "offered", times: [seoul("2027-01-08"), seoul("2027-01-06")] })
    ).toBe("2027-01-07")
  })

  it("takes a zone by its area and in its own case, never an abbreviation", () => {
    const zoned = (zone: string): unknown =>
      worksheetWith({
        replyBy: { day: "2027-01-06", time: "09:00", until: null, zone },
      })
    for (const zone of [
      "UTC",
      "Asia/Kolkata",
      "Etc/GMT+8",
      "America/Port-au-Prince",
      "America/Argentina/Buenos_Aires",
    ]) {
      expect([zone, findings(zoned(zone))]).toEqual([zone, []])
    }
    for (const zone of [
      "BST",
      "CST",
      "IST",
      "Pacific",
      "europe/london",
      "America/los_Angeles",
    ]) {
      expect([zone, read(zoned(zone)).ok]).toEqual([zone, false])
    }
    expect(findings(zoned("America/New_york"))).toEqual([
      expect.stringContaining("America/New_york is no time zone"),
    ])
  })

  it("takes a link only in the form every reader takes alike", () => {
    expect(read(worksheetWith({ page: "https://a.example/~me" })).ok).toBe(true)
    for (const link of [
      "https:///a.example/x",
      "HTTPS://a.example/x",
      "https://a.example/\u0000",
      "https://a.example/\u200b",
      "https://a.example/x y",
      "https://a.example\\x",
      "https://é.example/x",
      "https://",
    ]) {
      for (const key of ["page", "message"]) {
        expect([link, key, read(worksheetWith({ [key]: link })).ok]).toEqual([
          link,
          key,
          false,
        ])
      }
    }
  })

  it("takes each fact at its bounds", () => {
    const at = { day: "2027-01-02", time: "13:00", until: "16:00", zone: null }
    for (const part of [
      { excerpt: "a".repeat(300) },
      {
        happens: { is: "offered", times: Array.from({ length: 12 }, () => at) },
      },
      { minutes: 6000, mode: "phone", place: "a".repeat(200) },
      { attempts: 100, ai: "allowed" },
      { replyBy: { ...at, until: "24:00" } },
      { attachments: Array.from({ length: 10 }, () => "a".repeat(200)) },
      {
        message:
          "https://mail.google.com/mail/?q=rfc822msgid:x%40mail.example#search/x",
      },
    ]) {
      expect(read(worksheetWith(part))).toMatchObject({ ok: true })
    }
  })

  it("finds a link to the email, which is never kept, though one still reads (C3114)", () => {
    expect(SAMPLES.map(({ message }) => asks(message).message)).toEqual(
      SAMPLES.map(() => null)
    )
    const message = "https://mail.google.com/mail/#all/18f0000000000004"
    expect(read(worksheetWith({ message }))).toMatchObject({ ok: true })
    expect(findings(worksheetWith({ message }))).toEqual([
      expect.stringContaining("leave `message` null"),
    ])
  })

  it("finds a window that ends before it starts, and what the mailbox would refuse", () => {
    const at = { day: "2027-01-02", time: "13:00", until: "13:00", zone: null }
    for (const [part, why] of [
      [{ replyBy: at }, "A window must end"],
      [{ page: "https://drive.google.com/file/d/x" }, "at cards.0.page"],
      [{ page: `https://a.example?${"a".repeat(256)}` }, "at cards.0.page"],
      [
        { excerpt: "See https://docs.google.com/uc?id=x" },
        "at cards.0.excerpt",
      ],
      [{ attachments: ["data:text/csv,x"] }, "at cards.0.attachments.0"],
      [{ place: "DRIVE.google.com/x" }, "at cards.0.place"],
      [
        {
          reply: {
            to: "a@b.example",
            ready: {
              subject: "Re: x",
              body: `${"a".repeat(200)}\r\n${"a".repeat(56)}`,
            },
          },
        },
        "at cards.0.reply.ready.body",
      ],
    ] as const) {
      expect(findings(worksheetWith(part))).toEqual([
        expect.stringContaining(why),
      ])
    }
    // As the mailbox reads the text sent: a tab's `t` lengthens a run, and
    // after a break `data:` begins no word.
    const reply = (body: string): unknown =>
      worksheetWith({
        reply: { to: "a@b.example", ready: { subject: "Re: x", body } },
      })
    expect(findings(reply(`\t${"a".repeat(255)}`))).toHaveLength(1)
    expect(findings(reply("x\ndata:text/csv,x"))).toEqual([])
    expect(findings(reply(`${"a".repeat(255)}\\n/uc`))).toHaveLength(1)
    expect(
      findings(worksheetWith({ ai: "allowed", excerpt: null }))
    ).toHaveLength(1)
  })

  it("finds a zone no calendar knows, wherever the time stands", () => {
    const at = {
      day: "2027-01-02",
      time: "17:00",
      until: null,
      zone: "Pacific/Nowhere",
    }
    for (const part of [
      { replyBy: at },
      { happens: { is: "set", at } },
      { happens: { is: "offered", times: [at] } },
    ]) {
      expect(findings(worksheetWith(part))).toEqual([
        expect.stringContaining("Pacific/Nowhere is no time zone"),
      ])
    }
  })
})

describe("an ask's id", () => {
  it("gives its message back, for each ask of it, and names none otherwise", () => {
    expect(
      ["mail-18f0a", "mail-18f0a-a2", "mail-18f0a-a9"].map(messageOf)
    ).toEqual(["18f0a", "18f0a", "18f0a"])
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
