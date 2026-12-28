/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import { keepOffer, keptOfferId } from "@/lib/clock/keeping"
import type { PracticeOffer } from "@/lib/clock/offer"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { cellsOf, isClockRecord, runsOf } from "@/lib/clock/record"
import {
  CLOCK_NOTE_MAX,
  CLOCK_RECORDS_KEY,
  clockRecords,
  clockRecordsAfresh,
  keepClockRecord,
} from "@/lib/clock/records"

import { ONE_OF_EACH } from "./one-of-each"
import { at, facts } from "./world"

describe("CLR1: a kept plan's runs make the same day back", () => {
  for (let day = 0; day < 14; day++) {
    it(`day ${String(day)}`, () => {
      const cells = freeze(day, facts(), CLOCK_POLICY, 0).cells
      expect(cellsOf(runsOf(cells))).toEqual(cells)
    })
  }

  const short: ReadonlyArray<[string, ReadonlyArray<[number, null]>]> = [
    ["one step short", [[287, null]]],
    ["far too many, without building them", [[1e10, null]]],
  ]
  it.each(short)("runs %s are not a plan", (_, cells) => {
    expect(cellsOf(cells)).toBeNull()
    const plan = ONE_OF_EACH.find((r) => r.kind === "plan")
    expect(isClockRecord({ ...plan, body: { ...plan?.body, cells } })).toBe(
      false
    )
  })
})

describe("CLR2: every record Clock keeps reads back as a record, and nothing else does", () => {
  for (const record of ONE_OF_EACH) {
    it(`${record.kind} ${record.id}`, () => {
      expect(isClockRecord(JSON.parse(JSON.stringify(record)))).toBe(true)
    })
  }

  it.each([
    ["an unknown kind", { kind: "mood" }],
    ["a day that is not whole", { day: 0.5 }],
    ["no id", { id: "" }],
    ["an id too long", { id: "x".repeat(65) }],
    ["a time that is not one", { recordedAt: "soon" }],
    ["a time not written as an ISO instant", { recordedAt: "Dec 7 2026" }],
    ["a body of another kind", { kind: "skip" }],
  ])("refuses %s", (_, change) => {
    expect(isClockRecord({ ...ONE_OF_EACH[0], ...change })).toBe(false)
  })

  it.each([
    [
      "a span that ends before it starts",
      5,
      { from: at(0, 8), until: at(0, 7), predictor: "sleep" },
    ],
    ["a day off that says more", 3, { off: true, from: 0 }],
    [
      "practice without which",
      0,
      { ...ONE_OF_EACH[0]?.body, practice: undefined },
    ],
    [
      "a way of saying it as a list",
      0,
      { ...ONE_OF_EACH[0]?.body, via: ["tap"] },
    ],
  ] as const)("refuses a body with %s", (_, i, body) => {
    expect(isClockRecord({ ...ONE_OF_EACH[i], body })).toBe(false)
  })
})

describe("CLR2: an offer reads back only as home keeps one (RD3b, #3950)", () => {
  const offer = ONE_OF_EACH.find((r) => r.kind === "offer")
  it.each([
    [
      "a window that ends before it starts",
      { until: "2026-12-08T18:00:00.000Z" },
    ],
    ["an instant not as the phone writes it", { from: "2026-12-08T19:00:00Z" }],
    ["a reason off the list", { because: "felt-right" }],
    ["a practice Clock doesn't plan", { practice: "chess" }],
    ["a field beyond its four", { task: "work/break" }],
  ])("refuses %s", (_, change) => {
    expect(
      isClockRecord({ ...offer, body: { ...offer?.body, ...change } })
    ).toBe(false)
  })

  it.each([
    ["the longest id a way in can name", "a".repeat(64), true],
    ["one past it", "a".repeat(65), false],
    ["the offer's own words", "planned-hour:topik:1560000:1560060", false],
  ] as const)("holds the id a way in names: %s", (_, id, reads) => {
    expect(isClockRecord({ ...offer, id })).toBe(reads)
  })
})

describe("CLR2: an offer is kept once a phone, under an id of its own (RD3b, C2394)", () => {
  beforeEach(() => localStorage.clear())
  const offer: PracticeOffer = {
    id: "planned-hour:topik:1560000:1560060",
    practice: "topik",
    window: { from: 1_560_000, until: 1_560_060 },
    because: { k: "planned-hour" },
  }

  it("keeps it once however often it is shown, and finds it again by what it is", () => {
    expect(keepOffer(offer)).toBe("kept")
    expect(keepOffer(offer)).toBe("kept")
    const kept = clockRecords()
    expect(kept).toHaveLength(1)
    const id = keptOfferId(offer)
    expect(id).toBe(kept[0]?.id)
    // An id home takes both as the record's and as a way in's offer.
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    // Another reason over the same window is another offer.
    expect(
      keptOfferId({
        ...offer,
        because: { k: "reported-stop", task: "home/eat" },
      })
    ).toBeUndefined()
  })
})

describe("CLR4: an answer to a split or a reminder reads back only in home's shape (C2203)", () => {
  const split = ONE_OF_EACH.find((r) => r.kind === "answer")
  if (split?.kind !== "answer") throw new Error("one of each has an answer")
  const body = split.body
  if (body.of !== "split") throw new Error("one of each's answer is a split")
  const common = {
    decision: "declined",
    policy: 8,
    recordedAt: at(0, 14),
    seq: 4,
  } as const
  const remind = {
    of: "remind",
    path: "home/sleep/prepare/teeth",
    missed: 3,
    ofRuns: 6,
  } as const
  const read = (body: object): boolean =>
    isClockRecord({ ...split, body: { ...common, ...body } })

  it("reads a split and a reminder", () => {
    expect(read(body)).toBe(true)
    expect(read(remind)).toBe(true)
  })

  it.each([
    ["an unknown way", { ...body, of: "anchor" }],
    ["no task", { ...body, path: "" }],
    ["no context", { ...body, context: "" }],
    ["neither a target nor an expectation", { ...body, as: "guess" }],
    ["no minutes", { ...body, minutes: 0 }],
    ["more than a day", { ...body, minutes: 1441 }],
    ["seen more often than there were days", { ...body, seen: 7 }],
    ["seen never", { ...body, seen: 0 }],
    ["missed more often than it ran", { ...remind, missed: 7 }],
    ["no decision", { ...body, decision: "maybe" }],
    ["a policy before the first", { ...body, policy: 0 }],
  ])("refuses %s", (_, body) => {
    expect(read(body)).toBe(false)
  })

  it("is folded in the order said, leaving one this phone can't read as kept", () => {
    const answer = (
      id: string,
      b: Extract<ClockRecord, { kind: "answer" }>["body"]
    ): ClockRecord => ({ ...split, id, body: b })
    const known = fold([
      answer("a2", { ...common, ...remind, recordedAt: at(0, 23), seq: 6 }),
      answer("a3", { ...body, context: "full-moon", seq: 5 }),
      answer("a4", { ...body, ...common, seq: 5 }),
    ])
    expect(known.answers).toEqual([
      {
        ...common,
        of: "split",
        task: "home/wake/in-bed",
        context: "first-off",
        as: "target",
        minutes: 120,
        usual: 120,
        otherwise: 25,
        seen: 6,
        ofDays: 6,
        seq: 5,
      },
      {
        ...common,
        of: "remind",
        task: "home/sleep/prepare/teeth",
        missed: 3,
        ofRuns: 6,
        recordedAt: at(0, 23),
        seq: 6,
      },
    ])
  })
})

describe("CLR3: the phone only adds records: one id holds one record for good", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("keeps each once, oldest first, and refuses a different record under a kept id", () => {
    for (const record of ONE_OF_EACH)
      expect(keepClockRecord(record)).toBe("kept")
    expect(keepClockRecord(ONE_OF_EACH[0])).toBe("kept")
    const rewritten: ClockRecord = {
      id: "w1",
      kind: "shift",
      day: 0,
      recordedAt: "2026-12-07T09:00:00.000Z",
      body: { off: true },
    }
    expect(keepClockRecord(rewritten)).toBe("taken")
    expect(clockRecords()).toEqual(ONE_OF_EACH)
  })

  it("refuses a record that would not read back, rather than keep it and lose it", () => {
    const first = ONE_OF_EACH[0]
    if (first.kind !== "check-in") throw new Error("fixture")
    const empty: ClockRecord = {
      ...first,
      id: "c2",
      body: { ...first.body, until: first.body.from },
    }
    expect(keepClockRecord(empty)).toBe("malformed")
    expect(keepClockRecord({ ...first, id: "x".repeat(65) })).toBe("malformed")
    const ids = clockRecords().map((r) => r.id)
    expect(ids).not.toContain("c2")
    expect(ids).not.toContain("x".repeat(65))
  })

  it("keeps text cut mid-character as home can store it, the cut half made U+FFFD", () => {
    const skip = ONE_OF_EACH[1]
    if (skip.kind !== "skip") throw new Error("fixture")
    const cut = "Too tired \uD83D"
    expect(
      keepClockRecord({ ...skip, id: "s2", body: { ...skip.body, why: cut } })
    ).toBe("kept")
    const kept = clockRecords().find((r) => r.id === "s2")
    expect(kept?.kind === "skip" && kept.body.why).toBe("Too tired \uFFFD")
  })

  it("refuses a note longer than the field takes, so home never refuses one for its size", () => {
    const event = ONE_OF_EACH[4]
    if (event.kind !== "event") throw new Error("fixture")
    const note = (n: number): ClockRecord => ({
      ...event,
      id: `e-${String(n)}`,
      body: { ...event.body, note: "x".repeat(n) },
    })
    expect(keepClockRecord(note(CLOCK_NOTE_MAX))).toBe("kept")
    expect(keepClockRecord(note(CLOCK_NOTE_MAX + 1))).toBe("too-long")
  })

  it("refuses a record past home's 64 KiB, which home would never take", () => {
    const plan = ONE_OF_EACH[6]
    if (plan.kind !== "plan") throw new Error("fixture")
    const label = "가".repeat(100)
    const cells = Array.from(
      { length: 288 },
      (_, i) =>
        [
          1,
          {
            k: "fact",
            kind: "work",
            label: `${label}${String(i)}`,
            source: "shift",
          },
        ] as const
    )
    expect(
      keepClockRecord({ ...plan, id: "p2", body: { ...plan.body, cells } })
    ).toBe("too-long")
  })
})

it("has a record this build couldn't read back once one can, in its place (UR1)", () => {
  localStorage.clear()
  const [first, second, third] = ONE_OF_EACH.map((record, index) => ({
    ...record,
    recordedAt: `2026-12-2${String(index % 3)}T09:00:00.000Z`,
  }))
  localStorage.setItem(
    CLOCK_RECORDS_KEY,
    JSON.stringify([first, { ...second, kind: `later-${second.kind}` }])
  )
  expect(keepClockRecord(third)).toBe("kept")
  expect(clockRecords().map(({ id }) => id)).toEqual([first.id, third.id])
  for (const key of Object.keys(localStorage))
    localStorage.setItem(
      key,
      (localStorage.getItem(key) ?? "").replaceAll('"later-', '"')
    )
  expect(clockRecordsAfresh().map(({ id }) => id)).toEqual([
    first.id,
    second.id,
    third.id,
  ])
})
