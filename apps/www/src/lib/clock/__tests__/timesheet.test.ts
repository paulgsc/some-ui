import { describe, expect, it } from "vitest"

import type { Block } from "@/lib/clock/blocks"
import type { Answer, Change } from "@/lib/clock/correct"
import { changesOf, leavesGap, outcomeOf } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import { dayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import type { World } from "@/lib/clock/observed"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { Row } from "@/lib/clock/timesheet"
import { guessName, reviewBlock, timesheetOf } from "@/lib/clock/timesheet"
import type { CheckIn, Happened, Minute, PlanVersion } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { at, said, world } from "./world"

const MON = 0
const NOW = at(MON, 21)
const kept: PlanVersion = freeze(
  MON,
  world(NOW).facts,
  CLOCK_POLICY,
  at(MON, 6)
)

function on(happened: Partial<Happened> = {}): {
  readonly world: World
  readonly view: DayView
} {
  const w = world(NOW, happened)
  const known: Known = {
    facts: w.facts,
    happened: w.happened,
    planOn: (day) => (day === MON ? kept : null),
    tunes: fold([]).tunes,
    answers: [],
  }
  return { world: w, view: dayView(MON, known, NOW, CLOCK_POLICY) }
}

const blocks = (rows: ReadonlyArray<Row>): ReadonlyArray<Block> =>
  rows.flatMap((r) => (r.k === "block" ? [r.block] : []))

const words = (changes: ReadonlyArray<Change>): ReadonlyArray<string> =>
  changes.map((c) => CLOCK_WORDS.correct.change(c, String))

describe("RD2: Today keeps what was said, the sensed place and Clock's guess apart", () => {
  const car = {
    car: [{ from: at(MON, 6, 35), until: at(MON, 7, 4) }],
    home: [],
  }

  it("shows a car stretch as a place line, with no drive said for it", () => {
    const { world: w, view } = on({ sensed: car })
    const { rows } = timesheetOf(view, w.happened.sensed)
    expect(rows.filter((r) => r.k === "place")).toEqual([
      {
        k: "place",
        place: { from: at(MON, 6, 35), until: at(MON, 7, 4), place: "car" },
      },
    ])
    const inside = blocks(rows).filter(
      (b) => b.from < at(MON, 7, 4) && b.until > at(MON, 6, 35)
    )
    expect(inside.every((b) => b.source === "not-said")).toBe(true)
  })

  it("reads the car, the drive reported and the five minutes before it apart (#3932)", () => {
    const { world: w, view } = on({
      sensed: car,
      checkIns: [
        said({ kind: "drive", from: at(MON, 6, 40), until: at(MON, 7, 4) }),
      ],
    })
    const { rows } = timesheetOf(view, w.happened.sensed)
    const record = blocks(rows)
    // The drive, to its exact reported end, not to the step's 7:05.
    expect(record.find((b) => b.source === "said")).toMatchObject({
      from: at(MON, 6, 40),
      until: at(MON, 7, 4),
      kind: "drive",
    })
    // The five minutes before it are not said.
    expect(
      record.find((b) => b.from <= at(MON, 6, 35) && at(MON, 6, 35) < b.until)
    ).toMatchObject({ source: "not-said", until: at(MON, 6, 40) })
    // And the car stays its own line, before both.
    const carAt = rows.findIndex((r) => r.k === "place")
    const driveAt = rows.findIndex(
      (r) => r.k === "block" && r.block.source === "said"
    )
    expect(carAt).toBeGreaterThan(-1)
    expect(carAt).toBeLessThan(driveAt)
  })

  it("shows time not said as one line, with Clock's guesses in their own list", () => {
    const { world: w, view } = on()
    const { rows, unconfirmed } = timesheetOf(view, w.happened.sensed)
    const record = blocks(rows)
    const notSaidAt = record.map((b) => b.past && b.source === "not-said")
    expect(notSaidAt.some((x, i) => x && notSaidAt[i + 1] === true)).toBe(false)
    const notSaid = record.filter((b) => b.past && b.source === "not-said")
    expect(notSaid.length).toBeGreaterThan(0)
    for (const b of notSaid) {
      expect(b.label).toBe(CLOCK_WORDS.source("not-said"))
      expect(b.kind).toBeNull()
    }
    // Each guess sits inside time not said.
    expect(unconfirmed.length).toBeGreaterThan(0)
    for (const line of unconfirmed)
      expect(
        notSaid.some((b) => b.from <= line.from && line.until <= b.until)
      ).toBe(true)
  })
})

describe("RD2: a review saves only the time picked, and leaves a later report alone", () => {
  const later = said({ kind: "rest", from: at(MON, 19), note: "couch" })
  const { world: w, view } = on({ checkIns: [later] })
  const { unconfirmed } = timesheetOf(view, w.happened.sensed)
  const line = unconfirmed.find((l) => l.until - l.from >= 60)
  if (line === undefined) throw new Error("a guess an hour long")
  const picked: Answer = {
    since: line.from + 15,
    until: line.from + 45,
    kind: "other",
    note: "",
    via: "tap",
  }

  it("opens on the line's own time, as Clock guessed it", () => {
    expect(reviewBlock(line)).toMatchObject({
      from: line.from,
      until: line.until,
      label: guessName(line),
      source: "not-said",
      past: true,
    })
  })

  it("previews nothing beyond the time picked", () => {
    // A gap review reads no kept plan, so it takes in and drops no guess.
    const outcome = outcomeOf(picked, null, w, null)
    expect(outcome).toMatchObject({
      k: "said",
      save: { from: picked.since, until: picked.until },
      replaces: null,
    })
    const changes = changesOf(outcome, w, null)
    expect(leavesGap(changes)).toBe(false)
    expect(changes).toEqual([])
  })

  it("leaves the rest of the guess unconfirmed and the later report as it was", () => {
    const after = on({
      checkIns: [
        later,
        said({ kind: "other", from: picked.since, until: picked.until }),
      ],
    })
    const next = timesheetOf(after.view, after.world.happened.sensed)
    const around = next.unconfirmed.filter(
      (l) => l.from >= line.from && l.until <= line.until
    )
    expect(around.map((l) => [l.from, l.until])).toEqual([
      [line.from, picked.since],
      [picked.until, line.until],
    ])
    const rest = blocks(next.rows).find((b) => b.from === at(MON, 19))
    expect(rest).toMatchObject({ source: "said", kind: "rest" })
  })
})

describe("C2320: an edit at a known boundary previews both sides", () => {
  const before = said({ kind: "leisure", from: at(MON, 18) })
  const edited = said({ kind: "rest", from: at(MON, 18, 35), note: "couch" })
  const w = world(NOW, { checkIns: [before, edited] })
  const edit = (since: Minute): ReadonlyArray<Change> => {
    const answer: Answer = {
      since,
      until: at(MON, 21),
      kind: "rest",
      note: "couch",
      via: "tap",
    }
    return changesOf(outcomeOf(answer, null, w, null, edited), w, edited)
  }

  it("moves the report before it to an earlier start, replacing nothing", () => {
    expect(edit(at(MON, 18, 20))).toEqual([
      { k: "boundary", was: before, at: at(MON, 18, 20) },
    ])
  })

  it("runs the report before it on to a later start", () => {
    expect(edit(at(MON, 18, 50))).toEqual([
      { k: "boundary", was: before, at: at(MON, 18, 50) },
    ])
    expect(words(edit(at(MON, 18, 50)))).toEqual([
      `Leisure now ends at ${String(at(MON, 18, 50))}, where this starts. No new entry.`,
    ])
  })

  it("previews no boundary when the start stays, or the report before has its own end", () => {
    expect(edit(at(MON, 18, 35))).toEqual([])
    const ended = said({
      kind: "leisure",
      from: at(MON, 18),
      until: at(MON, 18, 35),
    })
    const w2 = world(NOW, { checkIns: [ended, edited] })
    const answer: Answer = {
      since: at(MON, 18, 20),
      until: at(MON, 21),
      kind: "rest",
      note: "couch",
      via: "tap",
    }
    const changes = changesOf(
      outcomeOf(answer, null, w2, null, edited),
      w2,
      edited
    )
    expect(changes.map((c) => c.k)).toEqual(["replaces"])
  })
})

describe("RD2: an overlap names what it overlaps, and for how long (#3932)", () => {
  const overlap = (was: CheckIn): ReadonlyArray<string> => {
    const w = world(NOW, { checkIns: [was] })
    const answer: Answer = {
      since: at(MON, 19, 20),
      until: at(MON, 19, 40),
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
    }
    return words(changesOf(outcomeOf(answer, null, w, null), w, null))
  }
  const span = { from: at(MON, 19, 15), until: at(MON, 19, 25) }

  it("names a meal dialled", () => {
    expect(overlap(said({ kind: "other", mode: "home/eat", ...span }))).toEqual(
      [
        `This replaces ${CLOCK_WORDS.dial.mode("home/eat")} from ${String(at(MON, 19, 20))} to ${String(at(MON, 19, 25))}.`,
      ]
    )
  })

  it("names something else by its note", () => {
    expect(overlap(said({ kind: "other", note: "lunch", ...span }))).toEqual([
      `This replaces Something else (lunch) from ${String(at(MON, 19, 20))} to ${String(at(MON, 19, 25))}.`,
    ])
  })
})
