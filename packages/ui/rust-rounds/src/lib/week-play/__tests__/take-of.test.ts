/**
 * What a week's take is for (C2551): every purpose reads back from the line
 * it writes, and a line no week names reads as none.
 */
import {
  goesAtOnce,
  lineOf,
  takeOf,
  waitsOnServed,
} from "@rust-rounds/lib/week-play/take-of"
import { describe, expect, it } from "vitest"

type TakeOf = NonNullable<ReturnType<typeof takeOf>>

const WEEK = "2026-w46"

const EVERY: ReadonlyArray<[string, TakeOf]> = [
  [`${WEEK}:QM-311`, { kind: "ticket", week: WEEK, ticket: "QM-311" }],
  [
    `${WEEK}:QM-311:2`,
    { kind: "point", week: WEEK, ticket: "QM-311", point: 2 },
  ],
  [`${WEEK}:opening:3`, { kind: "opening", week: WEEK, n: 3 }],
  [
    `${WEEK}:PASTE:2026-11-09T17:04:00.000Z`,
    { kind: "paste", week: WEEK, at: "2026-11-09T17:04:00.000Z" },
  ],
  [
    `${WEEK}:QM-311:academy:friction`,
    { kind: "friction", week: WEEK, ticket: "QM-311", step: "academy" },
  ],
  [
    `${WEEK}:FOCUS:2026-11-09T17:04:00.000Z`,
    { kind: "focus", week: WEEK, at: "2026-11-09T17:04:00.000Z" },
  ],
  [
    `${WEEK}:QM-311:reading:12:2026-11-09T17:04:00.000Z`,
    {
      kind: "reading",
      week: WEEK,
      ticket: "QM-311",
      n: 12,
      at: "2026-11-09T17:04:00.000Z",
    },
  ],
]

describe("what a week's take is for", () => {
  it.each(EVERY)("reads %s back as it was written", (line, of) => {
    expect(takeOf(line)).toEqual(of)
    expect(lineOf(of)).toBe(line)
  })

  it.each([
    "",
    WEEK,
    `${WEEK}:`,
    `${WEEK}:QM-311:0`,
    `${WEEK}:QM-311:01`,
    `${WEEK}:QM-311:100`,
    `${WEEK}:QM-311:2:verdict`,
    `${WEEK}:QM-311:desk:friction`,
    `${WEEK}:QM-311:read:friction:1`,
    `${WEEK}:opening:x`,
    `${WEEK}:opening:10`,
    `${WEEK}:QM-311:x:2`,
    `${WEEK}:PASTE`,
    `${WEEK}:FOCUS:`,
    // A reflection always names its ticket, its place and its moment.
    `${WEEK}:reading:2:2026-11-09T17:04:00.000Z`,
    `${WEEK}:QM-311:reading:0:2026-11-09T17:04:00.000Z`,
    `${WEEK}:QM-311:reading:02:2026-11-09T17:04:00.000Z`,
    `${WEEK}:QM-311:reading:100:2026-11-09T17:04:00.000Z`,
    `${WEEK}:QM-311:reading:2:`,
    `${WEEK}:QM-311:reading:2`,
    `${WEEK}:qm:reading:2:2026-11-09T17:04:00.000Z`,
  ])("reads %j as no week's take", (line) => {
    expect(takeOf(line)).toBeNull()
  })

  it("holds a point's, an opening's, a friction, a focus and a reading's take for a home that serves this build, and no other", () => {
    expect(
      EVERY.filter(([, of]) => waitsOnServed(of)).map(([, of]) => of.kind)
    ).toEqual(["point", "opening", "friction", "focus", "reading"])
  })

  it("sends what's in the way, a focus and a reflection home as soon as they are said, and no other", () => {
    expect(
      EVERY.filter(([, of]) => goesAtOnce(of)).map(([, of]) => of.kind)
    ).toEqual(["friction", "focus", "reading"])
  })
})
