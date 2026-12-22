import type { RustcRun } from "@rust-rounds/lib/formats"
import { RustcRunSchema } from "@rust-rounds/lib/formats"
import type { Chapter, ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import { readingsFile } from "@rust-rounds/lib/formats/chapter"
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"
import { briefWeeks, prepare } from "@rust-rounds/lib/monday/bundle"
import { finish } from "@rust-rounds/lib/monday/finish"
import { answerName, fold, foldsAtOnce } from "@rust-rounds/lib/monday/fold"
import type { Pages } from "@rust-rounds/lib/monday/reader"
import {
  SAMPLE_BRIEF,
  SAMPLE_NOW,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
  SAMPLE_VALUES,
} from "@rust-rounds/lib/monday/sample"
import sampleRuns from "@rust-rounds/lib/monday/sample/runs.json"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import {
  readWeek,
  revisionProblems,
  WEEK_V2_MAX_BYTES,
} from "@rust-rounds/lib/week-check"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const RUNS: Record<string, RustcRun> = z
  .record(z.string(), RustcRunSchema)
  .parse(sampleRuns)

/** Week 47 as the sample's Monday run puts it in `brief`. */
function week47(): MailboxFile {
  const { bundle, history } = prepare({
    now: SAMPLE_NOW,
    brief: SAMPLE_BRIEF,
    records: SAMPLE_RECORDS,
    transcripts: SAMPLE_TRANSCRIPTS,
  })
  const done = finish({ bundle, history, values: SAMPLE_VALUES, runs: RUNS })
  if (!done.ok) throw new Error(done.problems.join("\n"))
  const file = done.files.find((f) => f.name === "rust-week-2026-w47.json")
  if (file === undefined) throw new Error("the sample run wrote no week 47")
  return file
}

/** Wednesday of week 47, while it is open. */
const WEDNESDAY = new Date("2026-11-18T20:00:00Z")
const STAMP = "rust-20261118T195500000Z"
const FOCUS = "2026-w47:FOCUS:2026-11-18T19:54:00.000Z"

/** The sample's TB-102 again as `id`, its figure renamed so ids stay unique. */
function ticketAs(id: string, figure: string): unknown {
  const ticket = ValuesSchema.parse(SAMPLE_VALUES).week?.tickets.find(
    (t) => t.id === "TB-102"
  )
  if (ticket === undefined) throw new Error("the sample has no TB-102")
  return JSON.parse(
    JSON.stringify(ticket)
      .replaceAll('"TB-102"', `"${id}"`)
      .replaceAll('"F3"', `"${figure}"`)
  )
}

/** The sample's runs of TB-102 under each of `ids`. */
const runsAs = (...ids: ReadonlyArray<string>): Record<string, RustcRun> => {
  const runs = { ...RUNS }
  for (const id of ids)
    for (const [key, run] of Object.entries(RUNS))
      if (key.startsWith("TB-102")) runs[key.replace("TB-102", id)] = run
  return runs
}

const valuesWith = (
  tickets: ReadonlyArray<unknown>,
  ask: string = STAMP,
  focus: string = FOCUS,
  week = "2026-w47"
): unknown => ({
  schema: "some-ui.rust-fold-values/1",
  ask,
  week,
  focus,
  sla: [],
  tickets,
})

const folded = (
  overrides: Partial<Parameters<typeof fold>[0]> = {}
): ReturnType<typeof fold> =>
  fold({
    brief: [week47()],
    now: WEDNESDAY,
    values: valuesWith([ticketAs("TB-104", "F9")]),
    runs: runsAs("TB-104"),
    heads: {},
    read: () => ({ kind: "no-clone" }),
    ...overrides,
  })

describe("monday fold (C2565)", () => {
  it("folds a focus's ticket into the open week as its second revision, then answers the ask", () => {
    const done = folded()
    if (!done.ok) throw new Error(done.problems.join("\n"))
    expect(done.files.map((f) => f.name)).toEqual([
      "rust-week-2026-w47-r2.json",
      "rust-answer-20261118T195500000Z.json",
    ])
    const [revision, answer] = done.files
    const before = readWeek(week47().body)
    const after = readWeek(revision?.body)
    if (!before.ok || !after.ok) throw new Error("a week doesn't read")
    expect(after.week.tickets.map((t) => t.id)).toEqual([
      "TB-101",
      "TB-102",
      "TB-103",
      "TB-104",
    ])
    expect(revisionProblems(before.week, after.week)).toEqual([])
    expect(after.week.tickets.map((t) => t.focus)).toEqual([
      undefined,
      undefined,
      undefined,
      FOCUS,
    ])
    expect(answer?.body).toEqual({
      schema: "some-ui.rust-answer/1",
      prompt: STAMP,
      at: WEDNESDAY.toISOString(),
      outcome: "folded",
    })
  })

  it("names the revision one past the newest in brief", () => {
    const first = folded()
    if (!first.ok) throw new Error(first.problems.join("\n"))
    const [r2] = first.files
    if (r2 === undefined) throw new Error("no revision")
    const done = folded({
      brief: [week47(), r2],
      values: valuesWith(
        [ticketAs("TB-105", "F10")],
        "rust-20261118T200500000Z",
        "2026-w47:FOCUS:2026-11-18T20:04:00.000Z"
      ),
      runs: runsAs("TB-105"),
    })
    if (!done.ok) throw new Error(done.problems.join("\n"))
    expect(done.files[0]?.name).toBe("rust-week-2026-w47-r3.json")
  })

  it("adds the new ticket's chapters to the week's published readings, once however often it runs (RR40)", () => {
    const text = (id: string): Chapter => ({
      id,
      what: "What",
      passage: [{ kind: "text", text: "Words.", depth: 0 }],
      credit: "Whose.",
      url: "https://doc.rust-lang.org/nomicon/moves.html",
      plain: ["Plainly."],
    })
    const page: Pages = () => {
      const doc = document.implementation.createHTMLDocument()
      doc.body.innerHTML = "<p>Words.</p>"
      return { kind: "page", doc }
    }
    const body = JSON.parse(JSON.stringify(week47().body))
    const run = (published: ReadingsFile): ReturnType<typeof fold> =>
      folded({
        brief: [
          {
            name: "rust-week-2027-w02.json",
            body: {
              ...body,
              id: "2027-w02",
              opens: "2027-01-11T00:00:00-08:00",
              due: "2027-01-17T23:59:00-08:00",
            },
          },
        ],
        now: new Date("2027-01-13T20:00:00Z"),
        values: valuesWith(
          [
            {
              ...z
                .record(z.string(), z.unknown())
                .parse(ticketAs("TB-104", "F9")),
              readings: [
                {
                  for: { kind: "ticket" },
                  source: "rustonomicon",
                  what: "What",
                  part: "Part",
                  why: "Why",
                  url: text("").url,
                  passage: { from: "Words.", to: "Words." },
                  plain: ["Plainly."],
                },
              ],
            },
          ],
          STAMP,
          FOCUS,
          "2027-w02"
        ),
        page,
        published,
      })
    const once = run(readingsFile("2027-w02", [text("tb-101-1")]))
    if (!once.ok || once.readings === null)
      throw new Error(once.ok ? "no readings" : once.problems.join("\n"))
    expect(once.readings.chapters.map(({ id }) => id)).toEqual([
      "tb-101-1",
      "tb-104-1",
    ])
    expect(run(once.readings)).toEqual(once)
  })

  it("folds nothing over a newest revision this build doesn't read, which it would drop", () => {
    const done = folded({
      brief: [
        week47(),
        { name: "rust-week-2026-w47-r2.json", body: { not: "a week" } },
      ],
    })
    expect(done).toEqual({
      ok: false,
      problems: [
        expect.stringMatching(
          /newest revision of 2026-w47 is r2, which this build doesn't read/
        ),
      ],
    })
  })

  it("answers alone a focus the week already holds, whose run ended before its answer", () => {
    const first = folded()
    if (!first.ok) throw new Error(first.problems.join("\n"))
    const [r2] = first.files
    if (r2 === undefined) throw new Error("no revision")
    const again = folded({ brief: [week47(), r2] })
    expect(again.ok && again.files.map((f) => f.name)).toEqual([
      "rust-answer-20261118T195500000Z.json",
    ])
  })

  it("answers alone a focus last week holds, when the next week is the one open", () => {
    const first = folded()
    if (!first.ok) throw new Error(first.problems.join("\n"))
    const [r2] = first.files
    if (r2 === undefined) throw new Error("no revision")
    const w47 = week47()
    const weekLater = (at: string): string =>
      new Date(Date.parse(at) + 7 * 24 * 3600 * 1000).toISOString()
    const body = z
      .looseObject({ opens: z.string(), due: z.string() })
      .parse(w47.body)
    const w48 = {
      name: "rust-week-2026-w48.json",
      body: {
        ...body,
        id: "2026-w48",
        opens: weekLater(body.opens),
        due: weekLater(body.due),
      },
    }
    const again = folded({
      brief: [w47, r2, w48],
      now: new Date("2026-11-24T20:00:00Z"),
      values: valuesWith([ticketAs("TB-104", "F9")], STAMP, FOCUS, "2026-w48"),
    })
    expect(again.ok && again.files.map((f) => f.name)).toEqual([
      "rust-answer-20261118T195500000Z.json",
    ])
  })

  it("refuses a focus that isn't a focus take's line", () => {
    const done = folded({
      values: valuesWith([ticketAs("TB-104", "F9")], STAMP, "2026-w47:PASTE:x"),
    })
    expect(done).toEqual({
      ok: false,
      problems: [expect.stringMatching(/isn't a focus take's line/)],
    })
  })

  it("folds nothing for an ask brief already holds the answer to", () => {
    const done = folded({
      brief: [week47(), { name: answerName(STAMP), body: {} }],
    })
    expect(done).toEqual({
      ok: false,
      problems: [expect.stringMatching(/is answered already/)],
    })
    const first = folded()
    if (!first.ok) throw new Error(first.problems.join("\n"))
    const [r2] = first.files
    if (r2 === undefined) throw new Error("no revision")
    const alone = foldsAtOnce(
      [week47(), r2],
      WEDNESDAY,
      valuesWith([ticketAs("TB-104", "F9")])
    )
    expect(alone?.ok && alone.files.map((f) => f.name)).toEqual([
      answerName(STAMP),
    ])
  })

  it("folds nothing into a week that isn't open", () => {
    const done = folded({ now: new Date("2026-11-23T09:00:00Z") })
    expect(done).toEqual({
      ok: false,
      problems: [expect.stringMatching(/2026-w47 isn't open now/)],
    })
  })

  it("refuses a focus that would pass the most tickets a week holds, to be said again for Monday", () => {
    const done = folded({
      values: valuesWith([
        ticketAs("TB-104", "F9"),
        ticketAs("TB-105", "F10"),
        ticketAs("TB-106", "F11"),
        ticketAs("TB-107", "F12"),
      ]),
      runs: runsAs("TB-104", "TB-105", "TB-106", "TB-107"),
    })
    expect(done).toEqual({
      ok: false,
      problems: [
        expect.stringMatching(
          /would hold 7 tickets.*at most 6.*answer the ask refused/
        ),
      ],
    })
  })

  describe("a week near home's size", () => {
    /** The sample's TB-101 (three exercises) again as TB-104, its figures renamed. */
    const big = (): unknown => {
      const ticket = ValuesSchema.parse(SAMPLE_VALUES).week?.tickets.find(
        (t) => t.id === "TB-101"
      )
      if (ticket === undefined) throw new Error("the sample has no TB-101")
      return JSON.parse(
        JSON.stringify(ticket)
          .replaceAll('"TB-101"', '"TB-104"')
          .replaceAll('"F1"', '"F8"')
          .replaceAll('"F2"', '"F9"')
      )
    }
    const runs = (): Record<string, RustcRun> => {
      const all = { ...RUNS }
      for (const [key, run] of Object.entries(RUNS))
        if (key.startsWith("TB-101")) all[key.replace("TB-101", "TB-104")] = run
      return all
    }
    /** Week 47 with its story `pad` characters longer. */
    const padded = (pad: number): MailboxFile => {
      const file = week47()
      const body = z.looseObject({ story: z.string() }).parse(file.body)
      return {
        ...file,
        body: { ...body, story: `${body.story}${"x".repeat(pad)}` },
      }
    }
    const sizeAt = (pad: number, academy: number): number => {
      const done = folded({
        brief: [padded(pad)],
        values: valuesWith([big()]),
        runs: runs(),
      })
      if (!done.ok) throw new Error(done.problems.join("\n"))
      const [revision] = done.files
      const week = z
        .looseObject({
          tickets: z.array(z.looseObject({ academy: z.array(z.unknown()) })),
        })
        .parse(revision?.body)
      const last = week.tickets.at(-1)
      if (last === undefined) throw new Error("no ticket")
      last.academy = last.academy.slice(0, academy)
      return new TextEncoder().encode(`${JSON.stringify(week, null, 2)}\n`)
        .length
    }

    it("asks for a shorter ticket when one with a smaller academy fits", () => {
      // Room for the new ticket with one exercise, and not with three.
      const pad = WEEK_V2_MAX_BYTES - sizeAt(0, 1) - 10
      const done = folded({
        brief: [padded(pad)],
        values: valuesWith([big()]),
        runs: runs(),
      })
      expect(done).toEqual({
        ok: false,
        problems: [
          expect.stringMatching(
            /bytes;.*shorten your ticket, never the week's own$/
          ),
        ],
      })
    })

    it("answers the week full when even the least ticket doesn't fit", () => {
      // Past the ceiling with one exercise, by more than week 47's own TB-101
      // would save if its three exercises were cut too, so this fails should
      // fold ever cut the week's own tickets.
      const pad =
        WEEK_V2_MAX_BYTES - sizeAt(0, 1) + 100 + (sizeAt(0, 3) - sizeAt(0, 1))
      const done = folded({
        brief: [padded(pad)],
        values: valuesWith([big()]),
        runs: runs(),
      })
      expect(done).toEqual({
        ok: false,
        problems: [
          expect.stringMatching(
            /too big for home even with your ticket's academy at its least \(1 exercise\); the week is full/
          ),
        ],
      })
    })
  })

  it("refuses a new ticket rustc hasn't run, and a figure id the week already uses", () => {
    const unrun = folded({ runs: RUNS })
    expect(unrun.ok ? [] : unrun.problems).toContainEqual(
      expect.stringMatching(/TB-104's program hasn't been run with rustc/)
    )
    const clash = folded({ values: valuesWith([ticketAs("TB-104", "F3")]) })
    expect(clash.ok ? [] : clash.problems).toContainEqual(
      expect.stringMatching(/"F3" names another constraint too/)
    )
  })

  it("stops at an academy item refused, as Monday's week does (RR38)", () => {
    const ticket = z
      .looseObject({ academy: z.array(z.unknown()) })
      .parse(ticketAs("TB-104", "F9"))
    const done = folded({
      values: valuesWith([
        {
          ...ticket,
          academy: [
            ...ticket.academy,
            {
              kind: "tour",
              title: "Why lint runs on Oxlint",
              why: "The move weighed speed against parity.",
              forks: [1],
              tests: [{ fork: 1, option: "A" }],
              keywords: ["Oxlint"],
              clarity: ["What did parity cost?"],
              decision: "#3854",
              stops: [
                {
                  says: "Every rule, in one place.",
                  code: {
                    repo: "some-ui",
                    path: "oxlint.config.ts",
                    lines: [1, 2],
                  },
                },
              ],
            },
          ],
        },
      ]),
    })
    expect(done.ok).toBe(false)
    expect(done.ok ? [] : done.problems).toContainEqual(
      expect.stringMatching(/tours and what-ifs start with/)
    )
  })

  it("settles at once, before anything runs, what needs no build", () => {
    expect(
      foldsAtOnce([week47()], WEDNESDAY, valuesWith([ticketAs("TB-104", "F9")]))
    ).toBe(null)
    expect(
      foldsAtOnce(
        [week47(), { name: answerName(STAMP), body: {} }],
        WEDNESDAY,
        valuesWith([ticketAs("TB-104", "F9")])
      )
    ).toEqual({
      ok: false,
      problems: [expect.stringMatching(/is answered already/)],
    })
  })

  it("names an answer for its ask's digits", () => {
    expect(answerName(STAMP)).toBe("rust-answer-20261118T195500000Z.json")
  })
})

describe("briefWeeks", () => {
  it("reads each week as its newest revision this build reads, as home serves it", () => {
    const done = folded()
    if (!done.ok) throw new Error(done.problems.join("\n"))
    const [revision] = done.files
    if (revision === undefined) throw new Error("no revision")
    const held = briefWeeks([
      week47(),
      revision,
      { name: "rust-week-2026-w47-r3.json", body: { not: "a week" } },
    ])
    expect(held.weeks.get("2026-w47")?.rev).toBe(2)
    expect(held.weeks.get("2026-w47")?.week.tickets).toHaveLength(4)
    expect(held.named.get("2026-w47")).toBe(3)
    expect(held.unread).toEqual([
      {
        name: "rust-week-2026-w47-r3.json",
        why: "not a week this build reads",
      },
    ])
  })
})
