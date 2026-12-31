import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
/**
 * A week's tracked time (RR26, C677) and the tracker's words: each span
 * once, home's close standing, refused spans apart, and words in the
 * owner's terms.
 */
import type { DeskStretch } from "@rust-rounds/lib/work-tracker/desk"
import { deskWork } from "@rust-rounds/lib/work-tracker/desk"
import type { HomeSpan } from "@rust-rounds/lib/work-tracker/home"
import type { SpanEvent, SpanStart } from "@rust-rounds/lib/work-tracker/record"
import type { WeekSpansKnown } from "@rust-rounds/lib/work-tracker/runtime"
import type { WeekTime } from "@rust-rounds/lib/work-tracker/week-time"
import { weekTime as timeOf } from "@rust-rounds/lib/work-tracker/week-time"
import {
  hoursMinutes,
  runningClock,
  TRACKER_WORDS,
} from "@rust-rounds/lib/work-tracker/words"
import { describe, expect, it } from "vitest"

const week = { id: "2026-w47", tickets: [{ id: "TB-101" }, { id: "TB-102" }] }

const weekTime = (
  of: typeof week,
  phone: WeekSpansKnown["phone"],
  spans: WeekSpansKnown["home"],
  refused: WeekSpansKnown["refused"],
  desk: WeekSpansKnown["desk"] = []
): WeekTime => timeOf(of, { phone, home: spans, desk, refused })

const start = (
  id: string,
  ticket: string,
  step: "read" | "academy" | "voice"
): SpanStart => ({
  kind: "start",
  id,
  at: "2026-11-19T09:40:00.000Z",
  week: "2026-w47",
  ticket,
  step,
  exercise: null,
  points: [1],
  device: "Pixel 8",
})
const close = (id: string, countedSeconds: number): SpanEvent => ({
  kind: "close",
  id,
  at: "2026-11-19T10:40:00.000Z",
  stoppedBy: "you",
  answer: "part",
  countedSeconds,
})
const home = (
  id: string,
  ticket: string,
  counted: number | null
): HomeSpan => ({
  id,
  week: "2026-w47",
  ticket,
  step: "academy",
  exercise: 1,
  points: [1],
  device: "Tablet",
  startedAt: "2026-11-18T09:40:00.000Z",
  keptAt: "2026-11-18T09:40:01.000Z",
  closed:
    counted === null
      ? null
      : {
          at: "2026-11-18T10:40:00.000Z",
          stoppedBy: "itself",
          answer: "part",
          countedSeconds: counted,
          keptAt: "2026-11-18T12:00:00.000Z",
        },
})

describe("the week's time", () => {
  it("counts each answered span once, by ticket and the step it started from", () => {
    const time = weekTime(
      week,
      [
        start("a", "TB-101", "read"),
        close("a", 600),
        start("b", "TB-101", "voice"),
        close("b", 1200),
        start("c", "TB-102", "read"), // still open: nothing yet
      ],
      [
        { ...home("a", "TB-101", 600), step: "read" }, // the same span as "a"
        home("d", "TB-102", 1800), // another device's
        home("e", "TB-102", null),
      ],
      () => false
    )
    expect(time.seconds).toBe(600 + 1200 + 1800)
    expect(time.spans).toBe(3)
    expect(time.tickets).toEqual([
      {
        ticket: "TB-101",
        byStep: { read: 600, academy: 0, voice: 1200 },
        seconds: 1800,
      },
      {
        ticket: "TB-102",
        byStep: { read: 0, academy: 1800, voice: 0 },
        seconds: 1800,
      },
    ])
  })

  it("keeps a span home refused out of the total, and counts it apart", () => {
    const time = weekTime(
      week,
      [start("a", "TB-101", "read"), close("a", 600)],
      [],
      (key) => key === "a/start"
    )
    expect(time).toMatchObject({ seconds: 0, spans: 0, refused: 1 })
  })

  it("counts an answered span once, whichever device started or answered it (WKT1)", () => {
    let checked = 0
    for (const isStartedHere of [true, false])
      for (const here of [null, 0, 600])
        for (const read of ["nothing", "start", 0, 700] as const)
          for (const refused of [null, "start", "close"] as const)
            for (const spanWeek of [week.id, "2026-w46"]) {
              // Home refuses only what this phone sent, and holds no span
              // whose start it refused.
              if (refused === "start" && (!isStartedHere || read !== "nothing"))
                continue
              if (refused === "close" && here === null) continue
              checked += 1
              const time = weekTime(
                week,
                [
                  ...(isStartedHere
                    ? [{ ...start("a", "TB-101", "academy"), week: spanWeek }]
                    : []),
                  ...(here === null ? [] : [close("a", here)]),
                ],
                read === "nothing"
                  ? []
                  : [
                      {
                        ...home("a", "TB-101", read === "start" ? null : read),
                        week: spanWeek,
                      },
                    ],
                // A refused start's close is refused with it.
                (key) =>
                  key === `a/${String(refused)}` ||
                  (refused === "start" && key === "a/close")
              )
              const isNamed =
                spanWeek === week.id && (isStartedHere || read !== "nothing")
              const answered =
                typeof read === "number" ? read : refused === null ? here : null
              const counted = isNamed ? answered : null
              const state = JSON.stringify([
                { isStartedHere, here, read, refused, spanWeek },
              ])
              expect(time.seconds, state).toBe(counted ?? 0)
              expect(time.spans, state).toBe(counted === null ? 0 : 1)
              expect(time.refused, state).toBe(
                isNamed && refused === "start" ? 1 : 0
              )
              expect(time.tickets[0]?.byStep.academy, state).toBe(counted ?? 0)
            }
    expect(checked).toBe(86)
  })

  it("counts a span's first answer here, as home keeps it", () => {
    const spans = [start("a", "TB-101", "read"), close("a", 0), close("a", 600)]
    expect(weekTime(week, spans, [], () => false)).toMatchObject({
      seconds: 0,
      spans: 1,
    })
  })
})

/** The same numbers every run, so a week that fails can be read again. */
function numbers(seed: number): (below: number) => number {
  let at = seed
  return (below) => {
    at = (Math.imul(at, 1_103_515_245) + 12_345) & 0x7f_ff_ff_ff
    return (at >>> 8) % below
  }
}

describe("the desk's work in the week's time (WKT2)", () => {
  const T0 = Date.parse("2026-11-19T09:00:00.000Z")
  const iso = (second: number): string =>
    new Date(T0 + second * 1000).toISOString()
  const TICKETS = ["TB-101", "TB-102"] as const

  it("counts each second once, over weeks of stretches and spans laid every way", () => {
    const seen = { overlapped: 0, part: 0, otherWeek: 0, several: 0 }
    for (let seed = 1; seed <= 2000; seed += 1) {
      const next = numbers(seed)
      const ticket = (): string => TICKETS[next(2)] ?? "TB-101"
      const other = "2026-w46"
      const desk = Array.from({ length: next(5) }, (_, n): DeskStretch => {
        const from = next(60)
        return {
          id: `d${String(n)}`,
          week: next(6) === 0 ? other : week.id,
          ticket: ticket(),
          exercise: 1 + next(3),
          at: iso(from),
          seconds: next(30),
          done: false,
        }
      })
      // The phone runs one span at a time, so they never overlap.
      let from = 0
      const spans = Array.from({ length: next(4) }, (_, n) => {
        from += next(12)
        const ran = next(30)
        const counted = [0, Math.floor(ran / 2), ran][next(3)] ?? ran
        const span = { id: `s${String(n)}`, from, ran, counted, of: ticket() }
        from += ran
        return span
      })
      const phone = spans.flatMap(({ id, from: at, ran, counted, of }) => [
        { ...start(id, of, "read"), at: iso(at) },
        { ...close(id, counted), at: iso(at + ran) },
      ])
      const mine = desk.filter((each) => each.week === week.id)
      const measured = new Set<number>()
      for (const each of mine) {
        const at = (Date.parse(each.at) - T0) / 1000
        for (let s = at; s < at + each.seconds; s += 1) measured.add(s)
      }
      let expected = measured.size
      for (const { from: at, ran, counted } of spans) {
        let twice = 0
        for (let s = at; s < at + ran; s += 1) if (measured.has(s)) twice += 1
        expected += Math.max(0, counted - twice)
        if (twice > 0) seen.overlapped += 1
        if (counted > 0 && counted < ran) seen.part += 1
      }
      if (mine.length < desk.length) seen.otherWeek += 1
      if (mine.length > 1) seen.several += 1
      const time = weekTime(week, phone, [], () => false, desk)
      const state = JSON.stringify({ seed, desk, spans })
      expect(time.seconds, state).toBe(expected)
      expect(time.spans, state).toBe(mine.length + spans.length)
      const byTicket = time.tickets.reduce((sum, each) => sum + each.seconds, 0)
      expect(byTicket, state).toBe(expected)
    }
    // Each way of the family came up often.
    for (const times of Object.values(seen)) expect(times).toBeGreaterThan(200)
  })

  it("reads no longer than the time was, where stretches share parts of a second", () => {
    const desk = Array.from({ length: 40 }, (_, n): DeskStretch => ({
      id: String(n),
      week: week.id,
      ticket: "TB-101",
      exercise: 1,
      at: new Date(T0 + n * 599_500).toISOString(),
      seconds: 600,
      done: false,
    }))
    const time = weekTime(week, [], [], () => false, desk)
    expect(time).toMatchObject({ seconds: 23_980, stretches: 40 })
  })

  it("takes the desk's time off a span home gave too, and counts it under the academy", () => {
    const stretch: DeskStretch = {
      id: "d",
      week: week.id,
      ticket: "TB-102",
      exercise: 2,
      at: "2026-11-18T10:00:00.000Z",
      seconds: 1200,
      done: true,
    }
    const time = weekTime(week, [], [home("a", "TB-101", 3600)], () => false, [
      stretch,
    ])
    expect(time).toMatchObject({ seconds: 3600, spans: 2 })
    expect(time.tickets.map(({ byStep }) => byStep.academy)).toEqual([
      2400, 1200,
    ])
  })

  it("says of each exercise how long, and whether one ran clean, never that it didn't", () => {
    const ticket = readWeek(TALLOWBROOK_WEEK_FILE)
    if (!ticket.ok) throw new Error("the /2 sample reads")
    const [first] = ticket.week.tickets
    if (first === undefined) throw new Error("its first ticket")
    const of = (
      id: string,
      exercise: number,
      at: number,
      done: boolean
    ): DeskStretch => ({
      id,
      week: ticket.week.id,
      ticket: first.id,
      exercise,
      at: iso(at),
      seconds: 600,
      done,
    })
    const work = deskWork(
      [
        of("a", 1, 0, true),
        // Later, broken again: it ran clean once all the same.
        of("b", 1, 900, false),
        // At the same time as the first: its own time is its own.
        of("c", 2, 0, false),
        // An exercise the ticket doesn't have.
        of("d", 99, 0, true),
        { ...of("e", 3, 0, true), ticket: "TB-999" },
        { ...of("f", 3, 0, true), week: "2020-w01" },
      ],
      ticket.week.id,
      first
    )
    expect(
      [...work].map(([n, { stretches, ...rest }]) => [
        n,
        { ...rest, stretches: stretches.map(({ id }) => id) },
      ])
    ).toEqual([
      [1, { seconds: 1200, isThrough: true, stretches: ["a", "b"] }],
      [2, { seconds: 600, isThrough: false, stretches: ["c"] }],
    ])
  })
})

const AT = Date.parse("2026-11-19T17:40:00Z")
const LATER = Date.parse("2026-11-19T19:40:00Z")

/** Every word the tracker's table can say, each with real arguments. */
function everyWord(): Array<string> {
  const w = TRACKER_WORDS
  const strings = (value: unknown): Array<string> =>
    typeof value === "string"
      ? [value]
      : typeof value === "object" && value !== null
        ? Object.values(value).flatMap(strings)
        : []
  return [
    ...strings(w),
    w.running(AT, 2520),
    w.sheet.started("QM-1", AT),
    w.sheet.stoppedItself(7_200_000, LATER),
    w.sheet.stoppedByYou(LATER),
    w.sheet.all(7200),
    w.sheet.part(90),
    w.counted("QM-1", 5400, AT, LATER),
    w.counted("QM-1", 0, AT, LATER),
    w.week.total(0, 0),
    w.week.total(5400, 1),
    w.week.total(11_040, 3),
    ...(["read", "academy", "voice"] as const).flatMap((step) => [
      w.week.step(step),
      w.week.bar("QM-1", step, 360),
    ]),
    w.week.ticketTotal(5400),
    w.week.refused(1),
    w.week.refused(2),
    w.desk.worked(20),
    w.desk.worked(540),
    w.desk.length(20),
    w.desk.exactly(110),
    w.desk.stretches(1),
    w.desk.stretches(2),
    w.desk.began("2026-11-19T17:40:00Z"),
  ]
}

describe("the tracker's words", () => {
  const shown = everyWord()

  it("are all here to check", () => {
    expect(shown.length).toBeGreaterThan(30)
  })

  it.each<[string, RegExp]>([
    [
      "a score or verdict",
      /\b(score|correct|wrong|verdict|grade|streak|level)\b/i,
    ],
    ["a status code", /\b[1-5]\d\d\b/],
    [
      "an internal name",
      /\b(span|sync|request|grant|status|home link|null|undefined|kind|idle|refused|server|409)\b/i,
    ],
  ])("hold no %s", (_, pattern) => {
    expect(shown.filter((word) => pattern.test(word))).toEqual([])
  })

  it("say a length as the owner reads one", () => {
    expect(hoursMinutes(0)).toBe("0 m")
    expect(hoursMinutes(42 * 60 + 59)).toBe("42 m")
    expect(hoursMinutes(5400)).toBe("1 h 30 m")
    expect(hoursMinutes(7200)).toBe("2 h")
    expect(runningClock(42 * 60)).toBe("0:42")
    expect(runningClock(65 * 60)).toBe("1:05")
  })

  it("say what was counted, on whose clock", () => {
    expect(
      TRACKER_WORDS.counted(
        "TB-101",
        5400,
        Date.parse("2026-11-19T17:40:00Z"),
        Date.parse("2026-11-19T19:40:00Z")
      )
    ).toBe("Counted 1 h 30 m at your desk on TB-101, 9:40 AM to 11:40 AM.")
  })
})
