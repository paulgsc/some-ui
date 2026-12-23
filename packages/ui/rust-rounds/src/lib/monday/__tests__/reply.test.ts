/**
 * The replies to a day's reflections on readings (RR40, #4156; C2755). The
 * family: where an ask stands (due, not yet, answered, another kind's), what
 * its take comes to at home (heard, unheard, not yet), whether its week and
 * reading are here, and what the model writes for it.
 */
import { answerName } from "@rust-rounds/lib/monday/answer"
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"
import type { Day } from "@rust-rounds/lib/monday/reply"
import { answersOf, DaySchema, dayOf } from "@rust-rounds/lib/monday/reply"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { describe, expect, it } from "vitest"

const WEEK = TALLOWBROOK_WEEK_FILE.id
const TICKET = TALLOWBROOK_WEEK_FILE.tickets[0]?.id ?? ""
const NOW = new Date("2027-01-13T14:10:00Z")
const URL = "https://doc.rust-lang.org/std/"

const stamp = (n: number): string => `rust-20270112T17000000${n}Z`

const reading = (what: string, chapter: string): unknown => ({
  for: { kind: "ticket" },
  source: "std",
  what,
  part: "The start",
  why: "It's what the options rest on.",
  minutes: 1,
  url: URL,
  chapter,
})

const week = (): MailboxFile => ({
  name: `rust-week-${WEEK}.json`,
  body: {
    ...TALLOWBROOK_WEEK_FILE,
    tickets: TALLOWBROOK_WEEK_FILE.tickets.map((ticket, i) =>
      i === 0
        ? {
            ...ticket,
            readings: [reading("One", "c-1"), reading("Two", "c-2")],
          }
        : ticket
    ),
  },
})

const lineOn = (n: number, at = "2027-01-12T17:00:00.000Z"): string =>
  `${WEEK}:${TICKET}:reading:${n}:${at}`

const asked = (n: number, ref: string, over: object = {}): MailboxFile => ({
  name: `${stamp(n)}.prompt.json`,
  body: {
    schema: "some-ui.rust-ask/1",
    prompt: stamp(n),
    ask: "reading",
    due: "2027-01-13T14:00:00Z",
    ref,
    ...over,
  },
})

const heard = (note: string, ref: string, over: object = {}): MailboxFile => ({
  name: `transcript-${note}-1.json`,
  body: {
    schema: "some-ui.voice-transcript/1",
    note,
    of: "rust-round",
    ref,
    at: "2027-01-12T17:00:20.000Z",
    text: `What ${note} says.`,
    ...over,
  },
})

const day = (
  over: Partial<Parameters<typeof dayOf>[0]> = {}
): ReturnType<typeof dayOf> =>
  dayOf({
    prompts: [asked(1, lineOn(2))],
    brief: [week()],
    transcripts: [heard("a", lineOn(2))],
    chapters: () => [],
    now: NOW,
    ...over,
  })

const values = (...replies: ReadonlyArray<unknown>): unknown => ({
  schema: "some-ui.rust-reply-values/1",
  replies,
})

describe("a day's reflections on readings", () => {
  it("lays out each due one with what was said and what was read, the earliest due first", () => {
    const chapter = {
      id: "c-2",
      what: "Two",
      passage: [{ kind: "text" as const, text: "Words.", depth: 0 }],
      credit: "Whose.",
      url: URL,
      plain: ["Plainly."],
    }
    const { due } = day({
      prompts: [
        asked(2, lineOn(1)),
        asked(1, lineOn(2), { due: "2027-01-13T13:00:00Z" }),
      ],
      transcripts: [heard("a", lineOn(2)), heard("b", lineOn(1))],
      chapters: (id) => (id === WEEK ? [chapter] : []),
    })
    // The ticket whole, so a reply knows what to keep back.
    for (const { ticket } of due)
      expect(Object.keys(ticket)).toEqual(
        expect.arrayContaining(["id", "forks", "program", "expect", "academy"])
      )
    expect(
      due.map(({ ask, reading: read, said }) => [
        ask,
        read.what,
        read.chapter,
        said,
      ])
    ).toEqual([
      [stamp(1), "Two", chapter, "What a says."],
      [stamp(2), "One", null, "What b says."],
    ])
    // As the run's folder keeps it between its two commands.
    expect(DaySchema.parse(JSON.parse(JSON.stringify(day())))).toEqual(day())
  })

  it("passes over an answered ask, another kind's and one not due yet", () => {
    expect(
      day({
        prompts: [
          asked(1, lineOn(2)),
          asked(2, lineOn(2), { ask: "focus" }),
          asked(3, lineOn(2), { due: "2027-01-14T14:00:00Z" }),
          { name: "drama-20270112T170000001Z.prompt.json", body: {} },
        ],
        brief: [week(), { name: answerName(stamp(1)), body: {} }],
      })
    ).toEqual({
      asOf: NOW.toISOString(),
      due: [],
      refused: [],
      waiting: [],
      later: 1,
    })
  })

  it("refuses what can have no reply, and waits on what may yet", () => {
    const standing = (over: Partial<Parameters<typeof dayOf>[0]>): string => {
      const { due, refused, waiting } = day(over)
      expect(due.length + refused.length + waiting.length).toBe(1)
      return refused.length === 1
        ? "refused"
        : waiting.length === 1
          ? "waits"
          : "due"
    }
    const garbled = { verdict: { kind: "garbled" } }
    expect(standing({})).toBe("due")
    expect(standing({ transcripts: [heard("a", lineOn(2), garbled)] })).toBe(
      "refused"
    )
    expect(standing({ prompts: [asked(1, lineOn(3))] })).toBe("refused")
    expect(
      standing({ prompts: [asked(1, `${WEEK}:FOCUS:2027-01-12T17:00:00Z`)] })
    ).toBe("refused")
    // Not heard yet: another take's words are never taken for it.
    expect(
      standing({
        transcripts: [heard("a", lineOn(2, "2027-01-12T18:00:00.000Z"))],
      })
    ).toBe("waits")
    // Blank words with no verdict are no hearing.
    expect(
      standing({ transcripts: [heard("a", lineOn(2), { text: " " })] })
    ).toBe("waits")
    expect(standing({ brief: [] })).toBe("waits")
    // A revision this build can't read may hold the reading.
    expect(
      standing({
        prompts: [asked(1, lineOn(3))],
        brief: [week(), { name: `rust-week-${WEEK}-r2.json`, body: {} }],
      })
    ).toBe("waits")
  })
})

describe("the answers to them", () => {
  const two: Day = day({
    prompts: [asked(1, lineOn(2)), asked(2, lineOn(1)), asked(3, lineOn(3))],
    transcripts: [heard("a", lineOn(2)), heard("b", lineOn(1))],
  })
  const reply = ["You have it: a borrow ends at its last use."]

  it("are the reply to each, and a refusal for what can have none", () => {
    const answers = answersOf(
      two,
      values({ ask: stamp(1), reply }, { ask: stamp(2), reply })
    )
    const base = { schema: "some-ui.rust-answer/1", at: NOW.toISOString() }
    expect(answers).toEqual({
      ok: true,
      files: [
        ...[1, 2].map((n) => ({
          name: answerName(stamp(n)),
          body: { ...base, prompt: stamp(n), outcome: "replied", reply },
        })),
        {
          name: answerName(stamp(3)),
          body: {
            ...base,
            prompt: stamp(3),
            outcome: "refused",
            note: "its week holds no such reading",
          },
        },
      ],
    })
  })

  it("wait until each owed a reply has one, and no other does", () => {
    const answers = answersOf(
      two,
      values(
        { ask: stamp(1), reply },
        { ask: stamp(1), reply },
        { ask: stamp(3), reply }
      )
    )
    expect(answers).toMatchObject({ ok: false })
    expect(answers.ok ? [] : answers.problems).toHaveLength(3)
  })

  it.each([
    ["nothing", []],
    ["more than 6 paragraphs", Array.from({ length: 7 }, () => "Yes.")],
    ["a line break", ["Two\nlines."]],
    ["a hidden line break", ["Two\u2028lines."]],
    ["a tab", ["a\tb"]],
    ["space at an end", ["Yes. "]],
    ["half an emoji", ["\ud83d"]],
    ["a data: address", ["As in data:text/plain;base64,aGk"]],
    ["a Drive link", ["See https://drive.google.com/file/d/1"]],
    ["a run of 256 characters", ["ab".repeat(128)]],
    ["over 4096 bytes across paragraphs", ["가".repeat(700), "가".repeat(700)]],
  ])("refuse %s, as the mailbox does", (_, wrong) => {
    expect(answersOf(day(), values({ ask: stamp(1), reply: wrong })).ok).toBe(
      false
    )
  })

  it("take a reply at its longest", () => {
    const longest = Array.from(
      { length: 6 },
      (_, i) => `${"가".repeat(227)}${i < 4 ? "ab" : "a"}`
    )
    expect(
      new TextEncoder().encode(longest.join("")).byteLength
    ).toBeLessThanOrEqual(4096)
    expect(answersOf(day(), values({ ask: stamp(1), reply: longest })).ok).toBe(
      true
    )
  })
})
