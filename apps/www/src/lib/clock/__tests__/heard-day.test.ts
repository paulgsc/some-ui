/**
 * A day said aloud, as Clock offers it back (CLK9, #3712): home's rows as
 * drafts, and a draft ready only once every piece is given (`heard-day.ts`).
 */
import { describe, expect, it } from "vitest"

import type { Draft, Offer } from "@/lib/clock/heard-day"
import {
  notReady,
  offersOf,
  practiceOf,
  readyOf,
  saidAt,
} from "@/lib/clock/heard-day"
import { isoDateOf } from "@/lib/clock/time"
import { DAY } from "@/lib/clock/types"
import type { DayRow } from "@/lib/home-link/day-heard"

const TUE = 1
const at = (hh: number, mm = 0): number => TUE * DAY + hh * 60 + mm
const offer = (draft: Draft, words = "said"): Offer => ({
  id: "1",
  words,
  draft,
})

describe("CLK9: home's rows become drafts on the note's day", () => {
  it("the spec's sentence: a sleep ending 06:30 and the shift 08:00–16:30", () => {
    const rows: ReadonlyArray<DayRow> = [
      {
        id: "1",
        words: "Slept till half six",
        row: "span",
        kind: "sleep",
        until: 390,
      },
      {
        id: "2",
        words: "Work ran eight to four thirty",
        row: "shift",
        from: 480,
        until: 990,
      },
    ]
    expect(offersOf(rows, TUE)).toEqual([
      {
        id: "1",
        words: "Slept till half six",
        draft: { k: "span", kind: "sleep", from: null, until: at(6, 30) },
      },
      {
        id: "2",
        words: "Work ran eight to four thirty",
        draft: {
          k: "shift",
          day: TUE,
          span: { from: at(8), until: at(16, 30) },
        },
      },
    ])
  })

  it("a time before midnight is the evening before", () => {
    const [sleep] = offersOf(
      [
        {
          id: "1",
          words: "slept from eleven",
          row: "span",
          kind: "sleep",
          from: -60,
          until: 390,
        },
      ],
      TUE
    )
    expect(sleep.draft).toMatchObject({
      from: TUE * DAY - 60,
      until: at(6, 30),
    })
  })

  it("practice said by its minutes names Clock's practice when it can, and waits for its start", () => {
    const [topik] = offersOf(
      [
        {
          id: "1",
          words: "did twenty minutes of TOPIK",
          row: "practice",
          activity: "TOPIK",
          minutes: 20,
        },
      ],
      TUE
    )
    expect(topik.draft).toEqual({
      k: "practice",
      practice: "topik",
      from: null,
      until: null,
      minutes: 20,
    })
  })

  it("a check-in starts at the minute home read", () => {
    const [now] = offersOf(
      [
        {
          id: "1",
          words: "I'm driving now",
          row: "check-in",
          kind: "drive",
          from: 1290,
        },
      ],
      TUE
    )
    expect(now.draft).toEqual({
      k: "now",
      kind: "drive",
      practice: null,
      from: at(21, 30),
    })
  })
})

describe("CLK9: a draft is ready only once every piece is given, never guessed", () => {
  it("a span with one end waits; with both, it keeps as said by voice, its words its note", () => {
    const half: Draft = {
      k: "span",
      kind: "sleep",
      from: null,
      until: at(6, 30),
    }
    expect(readyOf(offer(half))).toBeNull()
    expect(
      readyOf(offer({ ...half, from: at(0) }, "Slept till half six"))
    ).toEqual({
      k: "span",
      answer: {
        kind: "sleep",
        since: at(0),
        until: at(6, 30),
        note: "Slept till half six",
        via: "voice",
      },
    })
  })

  it("a span that ends at or before it starts is never ready", () => {
    expect(
      readyOf(offer({ k: "span", kind: "rest", from: at(9), until: at(9) }))
    ).toBeNull()
  })

  it("practice needs which and when; its minutes give its end", () => {
    const said: Draft = {
      k: "practice",
      practice: null,
      from: at(19),
      until: null,
      minutes: 20,
    }
    expect(readyOf(offer(said))).toBeNull()
    expect(
      readyOf(offer({ ...said, practice: "topik", from: null }))
    ).toBeNull()
    expect(readyOf(offer({ ...said, practice: "topik" }))).toMatchObject({
      k: "span",
      answer: {
        kind: "practice",
        practice: "topik",
        since: at(19),
        until: at(19, 20),
      },
    })
  })

  it("the shift keeps as the day's corrected shift", () => {
    const span = { from: at(8), until: at(16, 30) }
    expect(readyOf(offer({ k: "shift", day: TUE, span }))).toEqual({
      k: "shift",
      day: TUE,
      span,
    })
  })

  it("a check-in keeps as said now; practice now waits for which", () => {
    expect(
      readyOf(
        offer(
          { k: "now", kind: "drive", practice: null, from: at(21) },
          "driving"
        )
      )
    ).toEqual({
      k: "now",
      saying: { kind: "drive", since: at(21), note: "driving", via: "voice" },
    })
    expect(
      readyOf(
        offer({ k: "now", kind: "practice", practice: null, from: at(21) })
      )
    ).toBeNull()
  })
})

describe("CLK9: an activity home heard names Clock's practice, or none", () => {
  it.each([
    ["TOPIK", "topik"],
    ["Korean", "topik"],
    ["Rust Rounds", "rust-rounds"],
    ["mock interview", "interview"],
    ["guitar", null],
    ["interview prep for rust", null],
    ["korean interview", null],
    ["trust exercises", null],
    ["frustration journaling", null],
  ])("%s", (activity, practice) => {
    expect(practiceOf(activity)).toBe(practice)
  })
})

describe("CLK9: the day a note is about, and when on it it was said", () => {
  it("names a Clock day by its ISO date: day 0 is Monday 1 January 2024", () => {
    expect(isoDateOf(0)).toBe("2024-01-01")
    expect(isoDateOf(1072)).toBe("2026-12-08")
  })

  it("gives the minute of the day a take was said on it, and none for another day", () => {
    const local = (day: number, hh: number, mm: number): string => {
      const at = new Date(2024, 0, 1 + day, hh, mm)
      return at.toISOString()
    }
    expect(saidAt(local(TUE, 21, 30), TUE)).toBe(21 * 60 + 30)
    expect(saidAt(local(TUE + 1, 7, 0), TUE)).toBeNull()
    expect(saidAt("not a time", TUE)).toBeNull()
  })
})

describe("CLK9: why a draft isn't ready says which: a piece missing, or times out of order", () => {
  it.each([
    [
      { k: "span", kind: "sleep", from: null, until: at(6) } as const,
      "missing",
    ],
    [{ k: "span", kind: "sleep", from: at(8), until: at(6) } as const, "order"],
    [
      {
        k: "practice",
        practice: null,
        from: at(9),
        until: null,
        minutes: 20,
      } as const,
      "missing",
    ],
    [
      {
        k: "practice",
        practice: "topik",
        from: at(9),
        until: at(8),
        minutes: null,
      } as const,
      "order",
    ],
    [
      { k: "shift", day: TUE, span: { from: at(9), until: at(9) } } as const,
      "order",
    ],
    [
      { k: "now", kind: "practice", practice: null, from: at(9) } as const,
      "missing",
    ],
    [{ k: "now", kind: "drive", practice: null, from: at(9) } as const, null],
  ])("%o", (draft, why) => {
    expect(notReady(offer(draft))).toBe(why)
  })
})
