import { describe, expect, it } from "vitest"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import type { Answer, Change } from "@/lib/clock/correct"
import { changesOf, keptEndOf, leavesGap, outcomeOf } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import { dayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { checkInEnd } from "@/lib/clock/observed"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { gaps } from "@/lib/clock/reckon"
import { reviewEvidence } from "@/lib/clock/reporting"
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
    modes: SEED_TREE,
    unread: [],
  }
  return { world: w, view: dayView(MON, known, NOW, CLOCK_POLICY) }
}

const blocks = (rows: ReadonlyArray<Row>): ReadonlyArray<Block> =>
  rows.flatMap((r) => (r.k === "block" ? [r.block] : []))

const words = (changes: ReadonlyArray<Change>): ReadonlyArray<string> =>
  changes.map((c) => CLOCK_WORDS.correct.change(c, String, SEED_TREE))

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
      {
        k: "boundary",
        was: before,
        at: at(MON, 18, 20),
        meets: true,
        shows: { k: "end" },
      },
    ])
  })

  it("runs the report before it on to a later start", () => {
    expect(edit(at(MON, 18, 50))).toEqual([
      {
        k: "boundary",
        was: before,
        at: at(MON, 18, 50),
        meets: true,
        shows: { k: "end" },
      },
    ])
    expect(words(edit(at(MON, 18, 50)))).toEqual([
      `Leisure now ends at ${String(at(MON, 18, 50))}, where this starts. No new entry.`,
    ])
  })

  it("previews nothing when the start stays, and a boundary for a report before with its own end (#3946)", () => {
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
    // Today shows it to 6:20 after the save: its shown end moves (RDB1).
    expect(changes).toEqual([
      {
        k: "boundary",
        was: ended,
        at: at(MON, 18, 20),
        meets: true,
        shows: { k: "end" },
      },
    ])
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
        `This replaces ${CLOCK_WORDS.dial.mode("home/eat", SEED_TREE)} from ${String(at(MON, 19, 20))} to ${String(at(MON, 19, 25))}.`,
      ]
    )
  })

  it("names something else by its note", () => {
    expect(overlap(said({ kind: "other", note: "lunch", ...span }))).toEqual([
      `This replaces Something else (lunch) from ${String(at(MON, 19, 20))} to ${String(at(MON, 19, 25))}.`,
    ])
  })
})

describe("C2320: a boundary is previewed only where saving puts it", () => {
  const before = said({ kind: "leisure", from: at(MON, 18) })
  const edited = said({ kind: "rest", from: at(MON, 18, 35), note: "couch" })
  const answer = (since: Minute, until: Minute): Answer => ({
    since,
    until,
    kind: "rest",
    note: "couch",
    via: "tap",
  })

  it("says where another report now ends the one before, when it comes first", () => {
    const dishes = said({ kind: "other", from: at(MON, 19), note: "dishes" })
    const w = world(NOW, { checkIns: [before, edited, dishes] })
    const changes = changesOf(
      outcomeOf(
        answer(at(MON, 19, 10), at(MON, 19, 30)),
        null,
        w,
        null,
        edited
      ),
      w,
      edited
    )
    expect(changes.find((c) => c.k === "boundary")).toEqual({
      k: "boundary",
      was: before,
      at: at(MON, 19),
      meets: false,
      shows: { k: "end" },
    })
  })

  it("names the end the save gives, for an edit that ends before now", () => {
    const w = world(NOW, { checkIns: [before, edited] })
    const changes = changesOf(
      outcomeOf(
        answer(at(MON, 18, 20), at(MON, 19, 30)),
        null,
        w,
        null,
        edited
      ),
      w,
      edited
    )
    expect(changes).toEqual([
      {
        k: "boundary",
        was: before,
        at: at(MON, 18, 20),
        meets: true,
        shows: { k: "end" },
      },
    ])
    // As kept: the edit in the saying's place, closed, started live.
    const saved = said({
      kind: "rest",
      from: at(MON, 18, 20),
      until: at(MON, 19, 30),
      startedLive: { from: at(MON, 18, 35), seq: edited.seq },
    })
    const after = world(NOW, { checkIns: [before, saved] })
    expect(checkInEnd(before, after)).toBe(at(MON, 18, 20))
  })
})

describe("#3935: the record and its gaps cut at the same minutes", () => {
  it("ends an open report's block where it runs out, off the grid", () => {
    const SAT = 5
    const now = at(SAT, 18)
    const open = said({ kind: "other", from: at(SAT, 10, 47) })
    const w = world(now, { checkIns: [open] })
    const known: Known = {
      facts: w.facts,
      happened: w.happened,
      planOn: () => null,
      tunes: fold([]).tunes,
      answers: [],
      modes: SEED_TREE,
      unread: [],
    }
    const view = dayView(SAT, known, now, CLOCK_POLICY)
    const report = blocksOf(view).find((b) => b.source === "said")
    expect(report?.until).toBe(checkInEnd(open, w))
    expect(report?.until).not.toBe(at(SAT, 14, 50))
  })

  it("starts the gap after a drive at its exact end, in the record and in Unconfirmed time", () => {
    const { world: w, view } = on({
      checkIns: [
        said({ kind: "drive", from: at(MON, 6, 40), until: at(MON, 7, 4) }),
      ],
    })
    const { rows, unconfirmed } = timesheetOf(view, w.happened.sensed)
    const gap = blocks(rows).find((b) => b.from === at(MON, 7, 4))
    expect(gap).toMatchObject({ source: "not-said" })
    expect(gaps(MON, w).some((g) => g.from === at(MON, 7, 4))).toBe(true)
    if (gap === undefined) return
    const inGap = unconfirmed.filter(
      (l) => l.from >= gap.from && l.until <= gap.until
    )
    // The guesses cover the gap: none of it is left without a line.
    expect(inGap.at(0)?.from).toBe(gap.from)
    expect(inGap.at(-1)?.until).toBe(gap.until)
    // And change where the plan does, on its grid, not five minutes from 7:04.
    for (const l of inGap.slice(1)) expect(l.from % 5).toBe(0)
  })
})

describe("C2322: keeping the earlier end is offered only where it says over nothing", () => {
  const lunch = said({ kind: "other", from: at(MON, 12), note: "Lunch" })
  const car = said({ kind: "drive", mode: "car", from: at(MON, 12, 20) })
  const move = (w: World): ReturnType<typeof keptEndOf> => {
    const answer: Answer = {
      since: at(MON, 12, 40),
      until: NOW,
      kind: "drive",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(answer, null, w, null, car)
    const changes = changesOf(outcome, w, car)
    const boundary = changes.find((c) => c.k === "boundary")
    if (boundary === undefined) throw new Error("a boundary")
    return keptEndOf(boundary, car, w, outcome)
  }

  it("keeps the report before at its old end", () => {
    expect(move(world(NOW, { checkIns: [lunch, car] }))).toMatchObject({
      since: at(MON, 12),
      until: at(MON, 12, 20),
      kind: "other",
      note: "Lunch",
    })
  })

  it("isn't offered over a span said afterwards inside it", () => {
    const call = said({
      kind: "other",
      from: at(MON, 12, 5),
      until: at(MON, 12, 10),
      note: "Call",
    })
    expect(move(world(NOW, { checkIns: [lunch, call, car] }))).toBeNull()
  })
})

describe("C2320: an editor open on an older version reads the entry as it is now", () => {
  // Saturday: no shift for the edit to cover.
  const SAT = 5

  it("previews the boundary from the corrected start", () => {
    const lunch = said({ kind: "other", from: at(SAT, 12), note: "Lunch" })
    const drive = said({ kind: "drive", from: at(SAT, 12, 20) })
    // Corrected since the editor opened: now from 12:25, in drive's line.
    const corrected = said({
      kind: "drive",
      from: at(SAT, 12, 25),
      line: { recordedAt: drive.recordedAt, seq: drive.seq },
    })
    const w = world(at(SAT, 21), { checkIns: [lunch, corrected] })
    const answer: Answer = {
      since: at(SAT, 12, 40),
      until: at(SAT, 21),
      kind: "drive",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(answer, null, w, null, drive)
    const changes = changesOf(outcome, w, drive)
    expect(changes).toEqual([
      {
        k: "boundary",
        was: lunch,
        at: at(SAT, 12, 40),
        meets: true,
        shows: { k: "end" },
      },
    ])
    const boundary = changes.at(0)
    if (boundary === undefined) throw new Error("a boundary")
    // Kept, Lunch ends where it ends now, 12:25, not the editor's 12:20.
    expect(keptEndOf(boundary, drive, w, outcome)).toMatchObject({
      until: at(SAT, 12, 25),
    })
  })
})

describe("C2320: a boundary is one the edited entry makes, not an equal time", () => {
  // Saturday: no shift. Other runs from 8:00 to its cap at 12:00; Rest was
  // said afterwards for 12:00-13:00, so it starts there but ends nothing.
  const SAT = 5
  const other = said({ kind: "other", from: at(SAT, 8) })
  const rest = said({ kind: "rest", from: at(SAT, 12), until: at(SAT, 13) })
  const w = world(at(SAT, 21), { checkIns: [other, rest] })

  it("previews no boundary when a span said afterwards starts at the cap", () => {
    expect(checkInEnd(other, w)).toBe(at(SAT, 12))
    const answer: Answer = {
      since: at(SAT, 11, 45),
      until: at(SAT, 11, 55),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const changes = changesOf(outcomeOf(answer, null, w, null, rest), w, rest)
    expect(changes.some((c) => c.k === "boundary")).toBe(false)
  })
})

describe("C2320 × C2262: a boundary preview says where Today will cut the report before", () => {
  // Saturday, default policy: Driving from 8:00 (its expected end is the
  // drive policy's), then Work from 8:35. Work's start moves later.
  const SAT = 5
  const NOW_SAT = at(SAT, 12)
  const driving = said({ kind: "drive", mode: "car", from: at(SAT, 8) })
  const work = said({
    kind: "work",
    mode: "work/working",
    from: at(SAT, 8, 35),
  })
  const w = world(NOW_SAT, { checkIns: [driving, work] })
  const expected = at(SAT, 8) + CLOCK_POLICY.driveMinutes
  const grace = expected + CLOCK_POLICY.reviewGraceMinutes
  const boundaryAt = (since: Minute): Change | undefined =>
    changesOf(
      outcomeOf(
        {
          since,
          until: NOW_SAT,
          kind: "work",
          note: "",
          via: "tap",
          going: true,
        },
        null,
        w,
        null,
        work
      ),
      w,
      work
    ).find((c) => c.k === "boundary")
  /** What Today reads at `m` once Work starts at `since`, saved in its line. */
  const savedAt = (since: Minute, m: Minute): string | undefined => {
    const moved = said({
      kind: "work",
      mode: "work/working",
      from: since,
      line: { recordedAt: work.recordedAt, seq: work.seq },
    })
    const after = world(NOW_SAT, { checkIns: [driving, moved] })
    return reviewEvidence(after).at(m)?.src
  }

  it.each([
    ["below the grace", grace - 10],
    ["exactly at it", grace],
  ])("runs the report on to a start %s, as saved", (_, since) => {
    expect(boundaryAt(since)).toEqual({
      k: "boundary",
      was: driving,
      at: since,
      meets: true,
      shows: { k: "end" },
    })
    expect(savedAt(since, since - 1)).toBe("said")
  })

  it("says the report is cut at its expected end past the grace (Codex's case)", () => {
    const since = at(SAT, 9, 40)
    expect(since).toBeGreaterThan(grace)
    expect(boundaryAt(since)).toEqual({
      k: "boundary",
      was: driving,
      at: expected,
      meets: false,
      shows: { k: "cut", runsOn: true },
    })
    // As saved: Driving to its expected end, then not said to the new start.
    expect(savedAt(since, expected - 1)).toBe("said")
    expect(savedAt(since, expected)).toBe("none")
    expect(savedAt(since, since - 1)).toBe("none")
    const change = boundaryAt(since)
    if (change === undefined) throw new Error("a boundary")
    expect(CLOCK_WORDS.correct.change(change, String, SEED_TREE)).toBe(
      `${CLOCK_WORDS.dial.mode("car", SEED_TREE)} now runs on, but Today shows it only to ${String(expected)}, its expected end. No new entry.`
    )
  })

  it("previews the report un-cut when the start moves back inside the grace", () => {
    // Work said at 9:35: Today already cuts Driving at 8:30.
    const late = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 9, 35),
    })
    const w2 = world(NOW_SAT, { checkIns: [driving, late] })
    expect(reviewEvidence(w2).at(at(SAT, 9))?.src).toBe("none")
    const since = at(SAT, 8, 40)
    const changes = changesOf(
      outcomeOf(
        {
          since,
          until: NOW_SAT,
          kind: "work",
          note: "",
          via: "tap",
          going: true,
        },
        null,
        w2,
        null,
        late
      ),
      w2,
      late
    )
    expect(changes).toEqual([
      {
        k: "boundary",
        was: driving,
        at: since,
        meets: true,
        shows: { k: "uncut", from: at(SAT, 8, 30) },
      },
    ])
  })

  it("says the report ends where a span said afterwards takes over", () => {
    const late = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 9, 35),
    })
    const call = said({
      kind: "other",
      from: at(SAT, 8, 50),
      until: at(SAT, 9),
      note: "Call",
    })
    const w3 = world(NOW_SAT, { checkIns: [driving, call, late] })
    const changes = changesOf(
      outcomeOf(
        {
          since: at(SAT, 8, 55),
          until: NOW_SAT,
          kind: "work",
          note: "",
          via: "tap",
          going: true,
        },
        null,
        w3,
        null,
        late
      ),
      w3,
      late
    )
    // Cut at 8:30 before; ended at 8:55 it is inside its grace, and shown
    // until Call takes over at 8:50.
    expect(changes.find((c) => c.k === "boundary")).toEqual({
      k: "boundary",
      was: driving,
      at: at(SAT, 8, 50),
      meets: false,
      shows: { k: "uncut", from: at(SAT, 8, 30) },
    })
  })

  it("previews nothing where Today's cut of the report stays as it was", () => {
    const late = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 9, 35),
    })
    const w4 = world(NOW_SAT, { checkIns: [driving, late] })
    const changes = changesOf(
      outcomeOf(
        {
          since: at(SAT, 9, 50),
          until: NOW_SAT,
          kind: "work",
          note: "",
          via: "tap",
          going: true,
        },
        null,
        w4,
        null,
        late
      ),
      w4,
      late
    )
    // Cut at 8:30 before the save and after it: Today shows Driving the same.
    expect(changes.some((c) => c.k === "boundary")).toBe(false)
  })

  it("names no 'not said' where a fact follows the cut (a weekday's shift)", () => {
    const k = said({ kind: "work", mode: "work/working", from: at(MON, 8, 35) })
    const wd = world(at(MON, 12), {
      checkIns: [said({ kind: "drive", mode: "car", from: at(MON, 8) }), k],
    })
    const changes = changesOf(
      outcomeOf(
        {
          since: at(MON, 9, 40),
          until: at(MON, 12),
          kind: "work",
          note: "",
          via: "tap",
          going: true,
        },
        null,
        wd,
        null,
        k
      ),
      wd,
      k
    )
    expect(changes.some((c) => c.k === "boundary")).toBe(true)
    const lines = changes.map((c) =>
      CLOCK_WORDS.correct.change(c, String, SEED_TREE)
    )
    expect(lines.some((l) => l.includes("not said"))).toBe(false)
  })
})

describe("C2320: moving a start later says how far the report before now runs", () => {
  const SAT = 5
  const NOW_SAT = at(SAT, 12)
  const edit = (
    w: World,
    editing: CheckIn,
    since: Minute,
    until: Minute
  ): Change | undefined =>
    changesOf(
      outcomeOf(
        { since, until, kind: "work", note: "", via: "tap" },
        null,
        w,
        null,
        editing
      ),
      w,
      editing
    ).find((c) => c.k === "boundary")

  it("to a session recorded in between", () => {
    const driving = said({ kind: "drive", mode: "car", from: at(SAT, 8) })
    const work = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 8, 20),
    })
    const w = world(NOW_SAT, {
      checkIns: [driving, work],
      recorded: [
        {
          from: at(SAT, 8, 30),
          minutes: 10,
          practice: "topik",
          reached: "finished",
        },
      ],
    })
    expect(edit(w, work, at(SAT, 8, 45), at(SAT, 9))).toEqual({
      k: "boundary",
      was: driving,
      at: at(SAT, 8, 30),
      meets: false,
      shows: { k: "end" },
    })
  })

  it("to another live start in between", () => {
    const driving = said({ kind: "drive", mode: "car", from: at(SAT, 8) })
    const work = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 8, 10),
    })
    const rest = said({ kind: "rest", from: at(SAT, 8, 25) })
    const w = world(NOW_SAT, { checkIns: [driving, work, rest] })
    expect(edit(w, work, at(SAT, 8, 40), at(SAT, 8, 50))).toMatchObject({
      k: "boundary",
      was: driving,
      at: at(SAT, 8, 25),
      meets: false,
    })
  })

  it("to its cap", () => {
    const other = said({ kind: "other", from: at(SAT, 7) })
    const work = said({
      kind: "work",
      mode: "work/working",
      from: at(SAT, 7, 30),
    })
    const w = world(NOW_SAT, { checkIns: [other, work] })
    expect(edit(w, work, at(SAT, 11, 30), NOW_SAT)).toMatchObject({
      k: "boundary",
      was: other,
      meets: false,
    })
  })
})

describe("C2322: keeping an end is offered only where it changes nothing but the minutes between", () => {
  it("is offered for an ended correction of a report said live", () => {
    const SAT = 5
    const other = said({ kind: "other", from: at(SAT, 8, 40) })
    const rest = said({ kind: "rest", from: at(SAT, 9) })
    // Rest corrected since to 9:00-9:30: ended, its live start kept.
    const ended = said({
      kind: "rest",
      from: at(SAT, 9),
      until: at(SAT, 9, 30),
      line: { recordedAt: rest.recordedAt, seq: rest.seq },
      startedLive: { from: rest.from, seq: rest.seq },
    })
    const w = world(at(SAT, 15), { checkIns: [other, ended] })
    const answer: Answer = {
      since: at(SAT, 9, 15),
      until: at(SAT, 9, 25),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(answer, null, w, null, ended)
    const boundary = changesOf(outcome, w, ended).find(
      (c) => c.k === "boundary"
    )
    if (boundary === undefined) throw new Error("a boundary")
    expect(keptEndOf(boundary, ended, w, outcome)).toMatchObject({
      since: at(SAT, 8, 40),
      until: at(SAT, 9),
      kind: "other",
    })
  })

  it("isn't offered where keeping it would also unsay minutes past the new start (#3946)", () => {
    const SAT = 5
    const other = said({ kind: "other", from: at(SAT, 8, 40) })
    const appointment = said({ kind: "appointment", from: at(SAT, 11, 20) })
    const span = said({
      kind: "rest",
      from: at(SAT, 10, 30),
      until: at(SAT, 11, 20),
    })
    const w = world(at(SAT, 15), { checkIns: [other, appointment, span] })
    const answer: Answer = {
      since: at(SAT, 10, 50),
      until: at(SAT, 11),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(answer, null, w, null, span)
    const boundary = changesOf(outcome, w, span).find((c) => c.k === "boundary")
    if (boundary === undefined) throw new Error("a boundary")
    // Other shows again under 11:00-11:20 once the span moves off it; kept
    // ending at 10:30, those minutes would be Not said too.
    expect(boundary).toMatchObject({ was: other, at: at(SAT, 11, 20) })
    expect(keptEndOf(boundary, span, w, outcome)).toBeNull()
  })
})

describe("RDB1: an edit of a span said afterwards previews every report whose shown run moves (#3946)", () => {
  const SAT = 5
  const NOW_SAT = at(SAT, 15)
  const other = said({ kind: "other", from: at(SAT, 8, 40) })
  const span = said({
    kind: "rest",
    from: at(SAT, 9),
    until: at(SAT, 9, 30),
  })
  const move = (
    w: World,
    since: Minute,
    until: Minute
  ): {
    readonly changes: ReadonlyArray<Change>
    readonly keep: ReturnType<typeof keptEndOf>
  } => {
    const answer: Answer = { since, until, kind: "rest", note: "", via: "tap" }
    const outcome = outcomeOf(answer, null, w, null, span)
    const changes = changesOf(outcome, w, span)
    const boundary = changes.find((c) => c.k === "boundary")
    return {
      changes,
      keep:
        boundary === undefined ? null : keptEndOf(boundary, span, w, outcome),
    }
  }

  it("names a report it no longer says over, and what it newly says over", () => {
    // Other runs on under the span and after it, to its cap.
    const w = world(NOW_SAT, { checkIns: [other, span] })
    const { changes } = move(w, at(SAT, 9, 15), at(SAT, 9, 45))
    expect(changes).toEqual([
      {
        k: "shows-again",
        was: other,
        run: { from: at(SAT, 9), until: at(SAT, 9, 15) },
      },
      {
        k: "replaces",
        was: other,
        overlap: { from: at(SAT, 9, 30), until: at(SAT, 9, 45) },
      },
    ])
    expect(words(changes)).toEqual([
      `Something else shows again from ${String(at(SAT, 9))} to ${String(at(SAT, 9, 15))}, as you said it.`,
      `This replaces Something else from ${String(at(SAT, 9, 30))} to ${String(at(SAT, 9, 45))}.`,
    ])
  })

  it("moves the end of the report before it, and offers to keep it where only the minutes between change", () => {
    const next = said({ kind: "appointment", from: at(SAT, 9, 30) })
    const w = world(NOW_SAT, { checkIns: [other, next, span] })
    const { changes, keep } = move(w, at(SAT, 9, 15), at(SAT, 9, 30))
    expect(changes).toEqual([
      {
        k: "boundary",
        was: other,
        at: at(SAT, 9, 15),
        meets: true,
        shows: { k: "end" },
      },
    ])
    expect(keep).toMatchObject({
      since: at(SAT, 8, 40),
      until: at(SAT, 9),
      kind: "other",
    })
  })

  it("names a report it no longer hides at all", () => {
    const hidden = said({
      kind: "leisure",
      from: at(SAT, 9, 10),
      until: at(SAT, 9, 20),
      recordedAt: span.recordedAt - 1,
    })
    const w = world(NOW_SAT, { checkIns: [hidden, span] })
    const { changes } = move(w, at(SAT, 10), at(SAT, 10, 30))
    expect(changes).toContainEqual({
      k: "shows-again",
      was: hidden,
      run: { from: at(SAT, 9, 10), until: at(SAT, 9, 20) },
    })
  })
})
