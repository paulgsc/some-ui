/**
 * A week's readings (RR39, #4153), each a chapter. The family: the week
 * before or from `READINGS_FROM`; a page that answers or doesn't, and holds
 * the passage or doesn't; a chapter Drive holds or lacks (a run told to go
 * without it is `finish-academy.test.ts`'s); and a passage or a chapter too
 * long. `source-page.test.ts` holds how a passage is copied.
 */
import type { ReadingValues } from "@rust-rounds/lib/formats/reading"
import { ReadingValuesSchema } from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type { Library, TicketReadings } from "@rust-rounds/lib/monday/reader"
import { chaptersOf, pagesOf, readingsOf } from "@rust-rounds/lib/monday/reader"
import { describe, expect, it } from "vitest"

const PAGE = "https://doc.rust-lang.org/reference/types/closure.html"

const page: Library["page"] = (url) =>
  url === PAGE
    ? {
        kind: "page",
        read: (): Document => {
          const doc = document.implementation.createHTMLDocument()
          doc.body.innerHTML = `<h2 id="modes">Modes</h2><p>The compiler tries each mode.</p><pre>let c = 1;</pre><p>${"word ".repeat(500)}end.</p>`
          return doc
        },
      }
    : { kind: "no-answer", why: "it answered 404" }

const reading: ReadingValues = ReadingValuesSchema.parse({
  for: { kind: "fork", fork: 1 },
  source: "rust-reference",
  what: "How a closure takes what it uses",
  part: "Capture modes, its first rule",
  why: "The thread's closure has to take the audio some way.",
  url: `${PAGE}#modes`,
  passage: { from: "The compiler tries", to: "let c = 1;" },
  plain: "The compiler picks the gentlest way that still works.",
})

const ticket = (...readings: Array<ReadingValues>): TicketReadings => ({
  id: "RR-101",
  title: "Hear a take",
  ...(readings.length === 0 ? {} : { readings }),
})

const CHAPTER = "https://drive.google.com/file/d/abc/view"
const NAME = "2027-w02-rr-101-1-how-a-closure-takes-what-it-uses.md"

/** What `readingsOf` gives and says, with Drive holding `held`. */
function read(
  of: TicketReadings,
  { week = READINGS_FROM, held = "" } = {}
): { readings: ReturnType<typeof readingsOf>; problems: Array<string> } {
  const problems: Array<string> = []
  const onDrive: Library["onDrive"] = ({ text }) =>
    text === held ? { kind: "held", url: CHAPTER } : { kind: "missing" }
  return {
    readings: readingsOf(of, week, { page, onDrive }, problems),
    problems,
  }
}

describe("a ticket's readings", () => {
  it("open their chapter, found on Drive by its own words, with the minutes counted", () => {
    expect(pagesOf([ticket(reading, reading)])).toEqual([PAGE])
    const [chapter] = chaptersOf([ticket(reading)], READINGS_FROM, page)
    expect(chapter?.name).toBe(NAME)
    expect(chapter?.text).toContain(
      "\n> The compiler tries each mode.\n>\n> ```\n> let c = 1;\n> ```\n"
    )
    expect(chapter?.text).toContain("under [MIT or Apache-2.0]")
    const { passage: _passage, plain: _plain, ...rest } = reading
    expect(read(ticket(reading), { held: chapter?.text ?? "" })).toEqual({
      readings: [{ ...rest, minutes: 1, chapter: CHAPTER }],
      problems: [],
    })
  })

  it("name the chapter to put on Drive", () => {
    expect(read(ticket(reading)).problems).toEqual([
      expect.stringContaining(`put reader/${NAME} there`),
    ])
  })

  it.each([
    [
      "a page that doesn't answer",
      { url: `${PAGE}l` },
      /doesn't answer: it answered 404/,
    ],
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
    ["too long a chapter", { plain: "word ".repeat(1200) }, /takes 7 minutes/],
  ])("are refused with %s, and make no chapter", (_, change, why) => {
    const wrong = { ...reading, ...change }
    expect(read(ticket(wrong))).toEqual({
      readings: undefined,
      problems: [expect.stringMatching(why)],
    })
    expect(chaptersOf([ticket(wrong)], READINGS_FROM, page)).toEqual([])
  })

  it("start with READINGS_FROM: none before it, at least one from it", () => {
    expect(read(ticket(reading), { week: "2027-w01" })).toEqual({
      readings: undefined,
      problems: [expect.stringMatching(/leave them out/)],
    })
    expect(read(ticket(), { week: "2027-w01" }).problems).toEqual([])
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
