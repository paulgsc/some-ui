/**
 * A week's readings (RR39, #4153), each a chapter of its published file
 * (RR40). The family: the week before or from `READINGS_FROM`; a page that
 * is there, isn't, is out of reach, or can't be read, and holds the passage or doesn't; and a passage or a
 * chapter too long. `source-page.test.ts` holds how a passage is copied.
 */
import type { Chapter } from "@rust-rounds/lib/formats/chapter"
import type { ReadingValues } from "@rust-rounds/lib/formats/reading"
import { ReadingValuesSchema } from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type { Pages, TicketReadings } from "@rust-rounds/lib/monday/reader"
import { pagesOf, readingsOf } from "@rust-rounds/lib/monday/reader"
import { describe, expect, it } from "vitest"

const PAGE = "https://doc.rust-lang.org/reference/types/closure.html"

const page: Pages = (url) => {
  if (url === `${PAGE}?down`) return { kind: "away", why: "it answered 503" }
  const doc = document.implementation.createHTMLDocument()
  if (url === `${PAGE}?deep`) {
    // Stands in for some 6,000 nested blocks, which take seconds to build.
    doc.querySelector = (): never => {
      throw new RangeError("Maximum call stack size exceeded")
    }
    return { kind: "page", doc }
  }
  if (url === `${PAGE}?ours`) {
    doc.querySelector = (): never => {
      throw new TypeError("a fault of ours")
    }
    return { kind: "page", doc }
  }
  if (url !== PAGE) return { kind: "wrong", why: "it answered 404" }
  doc.body.innerHTML = `<h2 id="modes">Modes</h2><p>The compiler tries each mode.</p><pre>let c = 1;</pre><p>${"word ".repeat(500)}end.</p>`
  return { kind: "page", doc }
}

const reading: ReadingValues = ReadingValuesSchema.parse({
  for: { kind: "fork", fork: 1 },
  source: "rust-reference",
  what: "How a closure takes what it uses",
  part: "Capture modes, its first rule",
  why: "The thread's closure has to take the audio some way.",
  url: `${PAGE}#modes`,
  passage: { from: "The compiler tries", to: "let c = 1;" },
  plain: ["The compiler picks the gentlest way that still works."],
})

const ticket = (...readings: Array<ReadingValues>): TicketReadings => ({
  id: "RR-101",
  ...(readings.length === 0 ? {} : { readings }),
})

/** What `readingsOf` gives, makes and says. */
function read(
  of: TicketReadings,
  week = READINGS_FROM
): {
  readings: ReturnType<typeof readingsOf>
  chapters: Array<Chapter>
  leftOut: Array<string>
  problems: Array<string>
} {
  const problems: Array<string> = []
  const chapters: Array<Chapter> = []
  const leftOut: Array<string> = []
  const reader = { page, chapters, leftOut }
  const readings = readingsOf(of, week, reader, problems)
  return { readings, chapters, leftOut, problems }
}

describe("a ticket's readings", () => {
  it("each name a chapter: the passage copied, its credit written, its minutes counted", () => {
    expect(pagesOf([ticket(reading, reading)])).toEqual([PAGE])
    const { passage: _passage, plain, ...rest } = reading
    expect(read(ticket(reading))).toEqual({
      readings: [{ ...rest, minutes: 1, chapter: "rr-101-1" }],
      chapters: [
        {
          id: "rr-101-1",
          what: reading.what,
          passage: [
            { kind: "text", text: "The compiler tries each mode.", depth: 0 },
            { kind: "code", code: "let c = 1;", depth: 0 },
          ],
          credit:
            "The Rust Reference: Capture modes, its first rule. By the Rust Project contributors, under MIT or Apache-2.0 (https://www.rust-lang.org/policies/licenses).",
          url: reading.url,
          plain,
        },
      ],
      leftOut: [],
      problems: [],
    })
  })

  it.each([
    ["a page that isn't there", { url: `${PAGE}l` }, /: it answered 404/],
    [
      "a passage that isn't there",
      { passage: { from: "The compiler guesses", to: "1;" } },
      /starts with "The compiler guesses"/,
    ],
    [
      "too long a passage",
      { passage: { from: "The compiler", to: "end." } },
      /passage is 50\d words/,
    ],
    [
      "too long a chapter",
      { plain: ["word ".repeat(1200)] },
      /takes 7 minutes/,
    ],
  ])("are refused with %s, and make no chapter", (_, change, why) => {
    expect(read(ticket({ ...reading, ...change }))).toEqual({
      readings: undefined,
      chapters: [],
      leftOut: [],
      problems: [expect.stringMatching(why)],
    })
  })

  it.each([
    ["is out of reach", "down", /it answered 503/],
    ["is nested past reading", "deep", /it can't be read/],
  ])(
    "are left out, and hold nothing back, when their page %s",
    (_, query, why) => {
      const { readings, chapters, leftOut, problems } = read(
        ticket({ ...reading, url: `${PAGE}?${query}` }, reading)
      )
      expect(readings).toHaveLength(1)
      expect(chapters).toHaveLength(1)
      expect(leftOut).toEqual([expect.stringMatching(why)])
      expect(problems).toEqual([])
    }
  )

  it("are never left out for a fault of ours", () => {
    expect(() => read(ticket({ ...reading, url: `${PAGE}?ours` }))).toThrow(
      "a fault of ours"
    )
  })

  it("start with READINGS_FROM: none before it, at least one from it", () => {
    expect(read(ticket(reading), "2027-w01")).toEqual({
      readings: undefined,
      chapters: [],
      leftOut: [],
      problems: [expect.stringMatching(/leave them out/)],
    })
    expect(read(ticket(), "2027-w01").problems).toEqual([])
    expect(read(ticket()).problems).toEqual([
      expect.stringMatching(/points at no reading/),
    ])
  })

  it("come only from the source they name", () => {
    const takes = (source: string, url: string): boolean =>
      ReadingValuesSchema.safeParse({ ...reading, source, url }).success
    expect(takes("rustonomicon", reading.url)).toBe(false)
    const paper = "https://arxiv.org/abs/2309.04134"
    expect(takes("ownership-paper", paper)).toBe(true)
    expect(takes("ownership-paper", `${paper}/../1706.03762`)).toBe(false)
    expect(takes("ownership-paper", `${paper}9`)).toBe(false)
  })
})
