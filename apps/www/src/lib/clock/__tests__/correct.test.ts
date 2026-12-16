import { describe, expect, it } from "vitest"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import type { Answer, Change, Outcome, Planned } from "@/lib/clock/correct"
import {
  askOf,
  changesOf,
  editSpan,
  fillLines,
  outcomeOf,
  plannedIn,
  recordsOf,
  skipRecords,
  undoRecords,
} from "@/lib/clock/correct"
import type { DayView, Stamp } from "@/lib/clock/day"
import { checkInRecord, dayView, modeRecord } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { observed } from "@/lib/clock/observed"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { gaps, sessionsOn } from "@/lib/clock/reckon"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { reviewEvidence } from "@/lib/clock/reporting"
import type { Happened, Kind, Minute, PlanVersion } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

import { at, facts, world } from "./world"

const MON = 0
const TUE = 1
const NOW = at(MON, 21)
const kept: PlanVersion = freeze(MON, facts(), CLOCK_POLICY, at(MON, 6))

/** What Clock knows on Monday at 21:00, with `happened`, Monday's plan kept at 06:00. */
function on(happened: Partial<Happened> = {}): {
  readonly world: World
  readonly known: Known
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
  return { world: w, known, view: dayView(MON, known, NOW, CLOCK_POLICY) }
}

let n = 0
const stamp = (now: Minute = NOW): Stamp => ({
  id: `r${String(++n)}`,
  at: new Date(Date.UTC(2026, 11, 7, 0, 0, n)).toISOString(),
  now,
})

/** A span said afterwards, Rest unless said otherwise. */
const answer = ({
  since,
  until,
  kind = "rest",
  note = "",
}: {
  readonly since: Minute
  readonly until: Minute
  readonly kind?: Exclude<Kind, "practice">
  readonly note?: string
}): Answer => ({ since, until, kind, note, via: "tap" })

/** The block of `view` that covers `m`. */
const blockAt = (view: DayView, m: Minute): Block => {
  const b = blocksOf(view).find((x) => x.from <= m && m < x.until)
  if (b === undefined) throw new Error(`no block at ${String(m)}`)
  return b
}

/** Monday's first planned practice hour. */
const firstPlanned = (): Planned => {
  const p = plannedIn(
    { from: MON * DAY, until: (MON + 1) * DAY },
    MON,
    kept.cells
  )
  if (p === null) throw new Error("Monday plans no practice")
  return { practice: p.practice, hours: p.hours.slice(0, 1) }
}

describe("CLC1: saving Work over a shift corrects that day's shift; anything else is said over it", () => {
  const { world: w, view } = on()
  const work = blockAt(view, at(MON, 10))
  const ask = askOf(work, view)

  it("asks about the shift of the day it belongs to", () => {
    expect(ask).toMatchObject({ k: "past", shiftDay: MON, said: null })
  })

  it("Work with new times is one corrected shift, even ending after now", () => {
    const a = answer({ kind: "work", since: at(MON, 8), until: at(MON, 22) })
    const outcome = outcomeOf(a, kept, w, MON)
    expect(outcome).toEqual({
      k: "shift",
      day: MON,
      span: { from: at(MON, 8), until: at(MON, 22) },
    })
    expect(changesOf(outcome, w, null)).toEqual([
      { k: "shift", span: { from: at(MON, 8), until: at(MON, 22) } },
    ])
    const records = recordsOf(outcome, a, [], stamp())
    expect(records).toHaveLength(1)
    expect(records.every(isClockRecord)).toBe(true)
    expect(fold(records).facts.shiftOn(MON)).toEqual({
      from: at(MON, 8),
      until: at(MON, 22),
      source: "corrected",
    })
  })

  it("Rest over the shift is said, and says it covers Work for those times", () => {
    const a = answer({ since: at(MON, 12), until: at(MON, 13) })
    const outcome = outcomeOf(a, kept, w, MON)
    expect(outcome.k).toBe("said")
    expect(changesOf(outcome, w, null)).toEqual([
      {
        k: "covers",
        fact: { k: "fact", kind: "work", label: "Work", source: "timesheet" },
      },
    ])
  })
})

describe("CLC2: a span said afterwards is kept up to now, with the guesses it contradicts dropped", () => {
  const { world: w } = on()

  it("sleep until 07:00 drops the guess of sleep after it, and the preview says so", () => {
    const a = answer({
      kind: "sleep",
      since: at(MON, 0, 30),
      until: at(MON, 7),
    })
    const outcome = outcomeOf(a, kept, w, null)
    const drop = {
      from: at(MON, 7),
      until: at(MON, 7, 30),
      label: "Sleep",
      predictor: "sleep",
      side: "after",
    }
    expect(changesOf(outcome, w, null)).toEqual([{ k: "drops", guess: drop }])
    const records = recordsOf(outcome, a, [], stamp())
    expect(records.every(isClockRecord)).toBe(true)
    expect(records.map((r) => [r.kind, r.body])).toEqual([
      [
        "check-in",
        expect.objectContaining({
          from: at(MON, 0, 30),
          until: at(MON, 7),
          kind: "sleep",
        }),
      ],
      [
        "dropped",
        { from: at(MON, 7), until: at(MON, 7, 30), predictor: "sleep" },
      ],
    ])
    expect(new Set(records.map((r) => r.id)).size).toBe(2)
  })

  it("a dropped guess is no longer shown or offered as Clock's guess", () => {
    const a = answer({
      kind: "sleep",
      since: at(MON, 0, 30),
      until: at(MON, 7),
    })
    const records = recordsOf(outcomeOf(a, kept, w, null), a, [], stamp())
    const after = on(fold(records).happened)
    expect(blockAt(after.view, at(MON, 7, 10))).toMatchObject({
      source: "not-said",
      kind: null,
    })
    const line = fillLines(after.view).find((l) => l.from === at(MON, 7))
    expect(line).toMatchObject({
      until: at(MON, 7, 30),
      guess: null,
      first: { k: "kind", kind: "other" },
    })
  })

  it("a span running past now is kept only up to now", () => {
    const a = answer({ since: at(MON, 20), until: at(MON, 23) })
    expect(outcomeOf(a, kept, w, null)).toMatchObject({
      k: "said",
      save: { until: NOW },
    })
  })

  it.each<[string, Answer]>([
    [
      "ends before it starts",
      answer({ since: at(MON, 19), until: at(MON, 18) }),
    ],
    ["starts at its end", answer({ since: at(MON, 19), until: at(MON, 19) })],
    ["lies wholly ahead", answer({ since: at(MON, 22), until: at(MON, 23) })],
  ])("saves nothing when the span %s", (_, a) => {
    const outcome: Outcome = outcomeOf(a, kept, w, null)
    expect(outcome).toEqual({ k: "empty" })
    expect(changesOf(outcome, w, null)).toEqual([{ k: "empty" }])
    expect(recordsOf(outcome, a, [], stamp())).toEqual([])
  })

  it("editing what was said replaces it without saying so, and keeps its note", () => {
    const first = recordsOf(
      outcomeOf(
        answer({ since: at(MON, 18), until: at(MON, 19), note: "couch" }),
        kept,
        w,
        null
      ),
      answer({ since: at(MON, 18), until: at(MON, 19), note: "couch" }),
      [],
      stamp()
    )
    const after = on({ checkIns: fold(first).happened.checkIns })
    const block = blockAt(after.view, at(MON, 18, 30))
    const ask = askOf(block, after.view)
    expect(ask).toMatchObject({ k: "past", said: { note: "couch" } })
    const said = ask?.k === "past" ? ask.said : null
    const changes: ReadonlyArray<Change> = changesOf(
      outcomeOf(
        answer({ since: at(MON, 17, 45), until: at(MON, 19) }),
        kept,
        after.world,
        null
      ),
      after.world,
      said
    )
    expect(changes.some((c) => c.k === "replaces")).toBe(false)
  })
})

describe("CLC3: a skip holds until it is taken back, and the newest record of an hour holds (C1756)", () => {
  it("skipped, undone, skipped again", () => {
    const planned = firstPlanned()
    const skipped = skipRecords(planned, "  Too tired ", stamp())
    const undone = undoRecords(fold(skipped).happened.skips, stamp())
    const again = skipRecords(planned, "No time", stamp())
    expect([...skipped, ...undone, ...again].every(isClockRecord)).toBe(true)
    expect(fold(skipped).happened.skips).toEqual([
      {
        hour: planned.hours[0],
        practice: planned.practice,
        why: "Too tired",
      },
    ])
    expect(fold([...skipped, ...undone]).happened.skips).toEqual([])
    // Whatever order they are read in, the newest holds.
    expect(fold([...again, ...undone, ...skipped]).happened.skips).toEqual([
      { hour: planned.hours[0], practice: planned.practice, why: "No time" },
    ])
  })

  it("a skipped hour shows as skipped, before now and ahead, and asks to be taken back", () => {
    const planned = firstPlanned()
    const hour = planned.hours[0] ?? 0
    const records = skipRecords(planned, "", stamp())
    const known: Known = { ...fold(records), planOn: () => kept }
    for (const now of [hour + 120, hour - 120]) {
      const view = dayView(MON, known, now, CLOCK_POLICY)
      const block = blockAt(view, hour)
      expect(block).toMatchObject({ source: "skipped", kind: null })
      expect(block.label).toMatch(/ skipped$/)
      expect(askOf(block, view)).toEqual({
        k: "skipped",
        skips: known.happened.skips,
      })
    }
  })

  it("taking a skip back takes back only the practice planned there", () => {
    const planned = firstPlanned()
    const hour = planned.hours[0] ?? 0
    const other = planned.practice === "topik" ? "interview" : "topik"
    const records = [
      ...skipRecords(planned, "", stamp()),
      ...skipRecords({ practice: other, hours: [hour] }, "", stamp()),
    ]
    const known: Known = { ...fold(records), planOn: () => kept }
    const view = dayView(MON, known, hour + 120, CLOCK_POLICY)
    expect(askOf(blockAt(view, hour), view)).toEqual({
      k: "skipped",
      skips: [{ hour, practice: planned.practice, why: "" }],
    })
  })

  it("planned practice ahead asks to be skipped", () => {
    const planned = firstPlanned()
    const hour = planned.hours[0] ?? 0
    const now = hour - 60
    const w = world(now)
    const view = dayView(
      MON,
      { ...fold([]), facts: w.facts, planOn: () => kept },
      now,
      CLOCK_POLICY
    )
    expect(askOf(blockAt(view, hour), view)).toMatchObject({
      k: "ahead",
      planned: { practice: planned.practice },
    })
  })
})

describe("CLC4: Fill in offers each gap, split where the plan changes, and asks about planned practice as skipped", () => {
  const { world: w, view } = on()
  const lines = fillLines(view)

  it("covers exactly the gaps", () => {
    const total = (
      spans: ReadonlyArray<{ from: number; until: number }>
    ): number => spans.reduce((t, s) => t + s.until - s.from, 0)
    expect(total(lines)).toBe(total(gaps(MON, w)))
    expect(
      lines.slice(1).every((l, i) => (lines.at(i)?.until ?? Infinity) <= l.from)
    ).toBe(true)
  })

  it("offers a guess's kind first, and skipping a planned hour", () => {
    const sleep = lines.find(
      (l) => l.guess?.k === "guess" && l.guess.label === "Sleep"
    )
    expect(sleep?.first).toEqual({ k: "kind", kind: "sleep" })
    const planned = lines.find((l) => l.guess?.k === "planned")
    expect(planned?.first.k).toBe("skip")
    expect(planned?.from).toBe(firstPlanned().hours[0])
  })

  it("Don't remember answers a gap: it is not asked about again", () => {
    const first = lines.at(0)
    if (first === undefined) throw new Error("no gap")
    const a = answer({ kind: "unknown", since: first.from, until: first.until })
    const after = on({
      checkIns: fold(recordsOf(outcomeOf(a, kept, w, null), a, [], stamp()))
        .happened.checkIns,
    })
    expect(fillLines(after.view).some((l) => l.from === first.from)).toBe(false)
  })
})

describe("CLC5: practice an app recorded is shown, never asked about", () => {
  it("asks nothing of a recorded session but what it was", () => {
    const { view } = on({
      recorded: [
        {
          from: at(MON, 19, 5),
          minutes: 28,
          practice: "topik",
          reached: "finished",
        },
      ],
    })
    expect(askOf(blockAt(view, at(MON, 19, 10)), view)).toEqual({
      k: "recorded",
      practice: "topik",
    })
  })
})

describe("CLC6: every record a correction makes is one Clock keeps", () => {
  it("each kind of save, ids distinct within a save", () => {
    const { world: w } = on()
    const practiced: Answer = {
      kind: "practice",
      practice: "interview",
      since: at(MON, 18),
      until: at(MON, 18, 40),
      note: "",
      via: "tap",
    }
    const saves: Array<ReadonlyArray<ClockRecord>> = [
      recordsOf(outcomeOf(practiced, kept, w, null), practiced, [], stamp()),
      skipRecords(
        { practice: "topik", hours: [at(MON, 19), at(MON, 20)] },
        "Something came up",
        stamp()
      ),
    ]
    for (const records of saves) {
      expect(records.every(isClockRecord)).toBe(true)
      expect(new Set(records.map((r) => r.id)).size).toBe(records.length)
    }
  })

  it("a span starting the evening before is kept on that day", () => {
    const { world: w } = on()
    const a = answer({
      kind: "sleep",
      since: at(MON, 0) - 60,
      until: at(MON, 6, 30),
    })
    const [said] = recordsOf(outcomeOf(a, kept, w, null), a, [], stamp())
    expect(said).toMatchObject({ kind: "check-in", day: MON - 1 })
  })
})

describe("CLE1: an edit of something said replaces it, counted once (#3932)", () => {
  const start = at(MON, 19, 25)
  const now = at(MON, 19, 35)
  const topik = (
    records: ReadonlyArray<ClockRecord>
  ): { known: Known; w: World; view: DayView } => {
    const known = fold(records)
    const w = world(now, known.happened)
    const view = dayView(
      MON,
      { ...known, planOn: () => kept },
      now,
      CLOCK_POLICY
    )
    return { known, w, view }
  }
  const dialled = modeRecord(
    "home/study/topik",
    { from: start },
    [],
    stamp(start)
  )
  /** Edits what was said at 19:27 to start at 19:30, To left at 19:35. */
  const edit = (
    records: ReadonlyArray<ClockRecord>
  ): ReadonlyArray<ClockRecord> => {
    const { w, view } = topik(records)
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    expect(said).not.toBeNull()
    const a: Answer = {
      since: at(MON, 19, 30),
      until: now,
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      going: true,
    }
    const outcome = outcomeOf(a, kept, w, null, said)
    expect(outcome).toMatchObject({ k: "said", going: true })
    return [...records, ...recordsOf(outcome, a, records, stamp(now))]
  }
  const sessions = (
    records: ReadonlyArray<ClockRecord>
  ): ReturnType<typeof sessionsOn> => {
    const { w } = topik(records)
    return sessionsOn(MON, w)
  }

  it("moving an ongoing start keeps one session, still going, from the new start", () => {
    const after = edit([dialled])
    expect(sessions([dialled])).toHaveLength(1)
    expect(sessions(after)).toEqual([
      { from: at(MON, 19, 30), practice: "topik" },
    ])
    const { w } = topik(after)
    expect(observed(at(MON, 19, 27), w)?.src).not.toBe("said")
    const live = observed(now - 1, w)
    expect(live).toMatchObject({
      src: "said",
      checkIn: { from: at(MON, 19, 30), mode: "home/study/topik" },
    })
    expect(live?.src === "said" ? live.checkIn.until : null).toBeUndefined()
    for (const r of after) expect(isClockRecord(r)).toBe(true)
  })

  it("the same edit saved again still leaves one", () => {
    const once = edit([dialled])
    const twice = edit(once)
    expect(sessions(twice)).toEqual([
      { from: at(MON, 19, 30), practice: "topik" },
    ])
    expect(topik(twice).known.happened.checkIns).toHaveLength(1)
  })

  it("a save that ends it before the latest step ends it there", () => {
    const { w, view } = topik([dialled])
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    const a: Answer = {
      since: start,
      until: at(MON, 19, 30),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(a, kept, w, null, said)
    const after = [dialled, ...recordsOf(outcome, a, [dialled], stamp(now))]
    expect(topik(after).known.happened.checkIns).toMatchObject([
      { from: start, until: at(MON, 19, 30), kind: "rest" },
    ])
    expect(sessions(after)).toEqual([])
  })

  it("a closed span edited, then saved again, leaves one, its note kept", () => {
    const evening = (records: ReadonlyArray<ClockRecord>): World =>
      world(NOW, fold(records).happened)
    const first = checkInRecord(
      {
        since: at(MON, 18),
        until: at(MON, 19),
        kind: "rest",
        note: "couch",
        via: "tap",
      },
      [],
      stamp(at(MON, 19))
    )
    const editOnce = (
      records: ReadonlyArray<ClockRecord>
    ): ReadonlyArray<ClockRecord> => {
      const w = evening(records)
      const said = w.happened.checkIns.at(0) ?? null
      expect(said).not.toBeNull()
      const a: Answer = {
        since: at(MON, 18, 15),
        until: at(MON, 19),
        kind: "rest",
        note: said?.note ?? "",
        via: "tap",
      }
      const outcome = outcomeOf(a, kept, w, null, said)
      expect(outcome).toMatchObject({ k: "said", going: false })
      return [...records, ...recordsOf(outcome, a, records, stamp())]
    }
    const twice = editOnce(editOnce([first]))
    const w = evening(twice)
    expect(w.happened.checkIns).toMatchObject([
      {
        from: at(MON, 18, 15),
        until: at(MON, 19),
        kind: "rest",
        note: "couch",
      },
    ])
    expect(observed(at(MON, 18, 5), w)?.src).not.toBe("said")
  })

  it("an edit opens on the whole saying, across midnight, and keeps both days", () => {
    const late = checkInRecord(
      {
        since: at(MON, 23),
        until: at(TUE, 1),
        kind: "rest",
        note: "",
        via: "tap",
      },
      [],
      stamp(at(TUE, 1))
    )
    const w = world(at(TUE, 9), fold([late]).happened)
    const said = w.happened.checkIns.at(0) ?? null
    if (said === null) throw new Error("nothing said")
    const span = editSpan(said, w)
    expect(span).toEqual({ from: at(MON, 23), until: at(TUE, 1), going: false })
    const a: Answer = {
      since: span.from,
      until: span.until,
      kind: "rest",
      note: "late film",
      via: "tap",
    }
    const outcome = outcomeOf(a, null, w, null, said)
    const after = fold([
      late,
      ...recordsOf(outcome, a, [late], stamp(at(TUE, 9))),
    ])
    expect(after.happened.checkIns).toMatchObject([
      { from: at(MON, 23), until: at(TUE, 1), note: "late film" },
    ])
  })

  it("a note given on a task dialled is kept: the edit is a check-in", () => {
    const { w, view } = topik([dialled])
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    const a: Answer = {
      since: start,
      until: now,
      kind: "practice",
      practice: "topik",
      note: "flashcards",
      via: "tap",
    }
    const outcome = outcomeOf(a, kept, w, null, said)
    const saved = recordsOf(outcome, a, [dialled], stamp(now))
    expect(saved[0]?.kind).toBe("check-in")
    const after = [dialled, ...saved]
    expect(topik(after).known.happened.checkIns).toMatchObject([
      { from: start, note: "flashcards", kind: "practice" },
    ])
    expect(sessions(after)).toHaveLength(1)
  })

  it("stays going only while the end was left alone and nothing later ends it", () => {
    const { w, view } = topik([dialled])
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    expect(said === null ? null : editSpan(said, w)).toEqual({
      from: start,
      until: at(MON, 19, 35),
      going: true,
    })
    const a = (over: { readonly going?: true }): Answer => ({
      since: at(MON, 19, 30),
      until: at(MON, 19, 35),
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      ...over,
    })
    // The end left alone keeps it going, however late the save: the
    // sheet left open past the next step still means "still going".
    const later = world(at(MON, 19, 41), w.happened)
    expect(
      outcomeOf(a({ going: true }), kept, later, null, said)
    ).toMatchObject({ going: true })
    // The end picked, even at the latest step, ends it there.
    expect(outcomeOf(a({}), kept, w, null, said)).toMatchObject({
      going: false,
    })
  })

  it("moved earlier and saved through a fresh fold, as keepAnswer reads it, it stays going", () => {
    // The sheet's saying and the save's world come from two folds, so the
    // saying edited is found by where it was said, not by reference.
    const { view } = topik([dialled])
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    const { w: fresh } = topik([dialled])
    expect(fresh.happened.checkIns).not.toContain(said)
    const a: Answer = {
      since: at(MON, 19, 20),
      until: now,
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      going: true,
    }
    const outcome = outcomeOf(a, kept, fresh, null, said)
    expect(outcome).toMatchObject({ k: "said", going: true })
    const after = [dialled, ...recordsOf(outcome, a, [dialled], stamp(now))]
    expect(sessions(after)).toEqual([
      { from: at(MON, 19, 20), practice: "topik" },
    ])
    expect(observed(now - 1, topik(after).w)).toMatchObject({ src: "said" })
  })

  it("moved before a later start, it is not said to stay going", () => {
    const leisure = modeRecord(
      "home/leisure",
      { from: at(MON, 19) },
      [],
      stamp(at(MON, 19))
    )
    const records = [
      leisure,
      modeRecord("home/study/topik", { from: start }, [leisure], stamp(start)),
    ]
    const { w, view } = topik(records)
    const ask = askOf(blockAt(view, at(MON, 19, 32)), view)
    const said = ask?.k === "past" ? ask.said : null
    const a: Answer = {
      since: at(MON, 18, 55),
      until: at(MON, 19, 35),
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      going: true,
    }
    expect(outcomeOf(a, kept, w, null, said)).toMatchObject({ going: false })
  })

  it("something a later dial already ended opens on where it ended, not going", () => {
    const leisure = modeRecord(
      "home/leisure",
      { from: at(MON, 19, 31) },
      [dialled],
      stamp(at(MON, 19, 31))
    )
    const w = world(at(MON, 19, 33), fold([dialled, leisure]).happened)
    const said = w.happened.checkIns.find((c) => c.from === start) ?? null
    if (said === null) throw new Error("nothing said")
    expect(editSpan(said, w)).toEqual({
      from: start,
      until: at(MON, 19, 31),
      going: false,
    })
  })

  it("something another start ends right now is not still going", () => {
    const leisure = modeRecord(
      "home/leisure",
      { from: at(MON, 19, 35) },
      [dialled],
      stamp(at(MON, 19, 35))
    )
    const w = world(at(MON, 19, 35), fold([dialled, leisure]).happened)
    const said = w.happened.checkIns.find((c) => c.from === start) ?? null
    if (said === null) throw new Error("nothing said")
    expect(editSpan(said, w)).toEqual({
      from: start,
      until: at(MON, 19, 35),
      going: false,
    })
  })

  it("its start moved to the current step, To left alone, it saves still going", () => {
    const w = world(at(MON, 19, 37), fold([dialled]).happened)
    const said = w.happened.checkIns.at(0) ?? null
    if (said === null) throw new Error("nothing said")
    const a: Answer = {
      since: at(MON, 19, 35),
      until: editSpan(said, w).until,
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      going: true,
    }
    expect(a.until).toBe(at(MON, 19, 35))
    expect(outcomeOf(a, kept, w, null, said)).toMatchObject({
      k: "said",
      going: true,
      save: { from: at(MON, 19, 35), until: at(MON, 19, 37) },
    })
  })

  it("an open report Today cut short, saved unchanged, still ends the one before it", () => {
    const SAT = 5
    const late = at(SAT, 22)
    const live = (
      kind: Exclude<Kind, "practice">,
      from: Minute,
      records: ReadonlyArray<ClockRecord>
    ): ClockRecord =>
      checkInRecord(
        { kind, since: from, note: "", via: "tap" },
        records,
        stamp(from)
      )
    const rest = live("rest", at(SAT, 18), [])
    const drive = live("drive", at(SAT, 19), [rest])
    const other = live("other", at(SAT, 21, 30), [rest, drive])
    const before = [rest, drive, other]
    const w = world(late, fold(before).happened)
    const said = w.happened.checkIns.find((c) => c.kind === "drive") ?? null
    if (said === null) throw new Error("nothing said")
    const span = editSpan(said, w)
    expect(span).toEqual({
      from: at(SAT, 19),
      until: at(SAT, 19, 30),
      going: false,
    })
    const a: Answer = {
      since: span.from,
      until: span.until,
      kind: "drive",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(a, null, w, null, said)
    const after = [...before, ...recordsOf(outcome, a, before, stamp(late))]
    const read = reviewEvidence(world(late, fold(after).happened)).at
    for (const m of [at(SAT, 20, 5), at(SAT, 20, 35), at(SAT, 21, 5)])
      expect(read(m)?.src).not.toBe("said")
  })

  it("an ended correction moved past a later start leaves that start going", () => {
    const SAT = 5
    const live = (
      kind: Exclude<Kind, "practice">,
      from: Minute,
      records: ReadonlyArray<ClockRecord>
    ): ClockRecord =>
      checkInRecord(
        { kind, since: from, note: "", via: "tap" },
        records,
        stamp(from)
      )
    const rest = live("rest", at(SAT, 18), [])
    const other = live("other", at(SAT, 19), [rest])
    const before = [rest, other]
    const late = at(SAT, 20)
    const w = world(late, fold(before).happened)
    const said = w.happened.checkIns.find((c) => c.kind === "rest") ?? null
    if (said === null) throw new Error("nothing said")
    const a: Answer = {
      since: at(SAT, 19, 15),
      until: at(SAT, 19, 30),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(a, null, w, null, said)
    const after = [...before, ...recordsOf(outcome, a, before, stamp(late))]
    const w2 = world(late, fold(after).happened)
    expect(observed(at(SAT, 19, 20), w2)).toMatchObject({
      src: "said",
      checkIn: { kind: "rest" },
    })
    expect(observed(at(SAT, 19, 45), w2)).toMatchObject({
      src: "said",
      checkIn: { kind: "other" },
    })
  })

  it("a report said in the same minute before the one corrected stays ended", () => {
    const SAT = 5
    const live = (
      kind: Exclude<Kind, "practice">,
      from: Minute,
      records: ReadonlyArray<ClockRecord>
    ): ClockRecord =>
      checkInRecord(
        { kind, since: from, note: "", via: "tap" },
        records,
        stamp(from)
      )
    const rest = live("rest", at(SAT, 19), [])
    const other = live("other", at(SAT, 19), [rest])
    const before = [rest, other]
    const late = at(SAT, 21)
    const w = world(late, fold(before).happened)
    const said = w.happened.checkIns.find((c) => c.kind === "other") ?? null
    if (said === null) throw new Error("nothing said")
    const a: Answer = {
      since: at(SAT, 19, 30),
      until: at(SAT, 20),
      kind: "other",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(a, null, w, null, said)
    const after = [...before, ...recordsOf(outcome, a, before, stamp(late))]
    const w2 = world(late, fold(after).happened)
    for (const m of [at(SAT, 20, 30), late - 1])
      expect(observed(m, w2)?.src).not.toBe("said")
  })

  it("a correction moved before a report it had ended leaves that report ended", () => {
    const SAT = 5
    const live = (
      kind: Exclude<Kind, "practice">,
      from: Minute,
      records: ReadonlyArray<ClockRecord>
    ): ClockRecord =>
      checkInRecord(
        { kind, since: from, note: "", via: "tap" },
        records,
        stamp(from)
      )
    const other = live("other", at(SAT, 18, 30), [])
    const rest = live("rest", at(SAT, 19), [other])
    const before = [other, rest]
    const late = at(SAT, 21)
    const w = world(late, fold(before).happened)
    const said = w.happened.checkIns.find((c) => c.kind === "rest") ?? null
    if (said === null) throw new Error("nothing said")
    const a: Answer = {
      since: at(SAT, 18),
      until: at(SAT, 18, 45),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const outcome = outcomeOf(a, null, w, null, said)
    const after = [...before, ...recordsOf(outcome, a, before, stamp(late))]
    const w2 = world(late, fold(after).happened)
    expect(observed(at(SAT, 18, 50), w2)).toMatchObject({
      src: "said",
      checkIn: { kind: "other" },
    })
    for (const m of [at(SAT, 19, 30), at(SAT, 20, 30), late - 1])
      expect(observed(m, w2)?.src).not.toBe("said")
  })

  it("a correction that names itself is read, not followed forever", () => {
    const self = checkInRecord(
      {
        kind: "rest",
        since: at(MON, 18),
        until: at(MON, 19),
        note: "",
        via: "tap",
      },
      [],
      stamp(at(MON, 19))
    )
    if (self.kind !== "check-in") throw new Error("not a check-in")
    const looped: ClockRecord = {
      ...self,
      body: {
        ...self.body,
        replaces: { recordedAt: self.body.recordedAt, seq: self.body.seq },
      },
    }
    expect(() => fold([looped])).not.toThrow()
  })

  it("a span said over a gap replaces nothing", () => {
    const a = answer({ since: at(MON, 18), until: at(MON, 19) })
    const outcome = outcomeOf(a, kept, world(now), null)
    expect(outcome).toMatchObject({ k: "said", replaces: null, going: false })
    expect(recordsOf(outcome, a, [], stamp(now))[0]?.body).not.toHaveProperty(
      "replaces"
    )
  })
})
