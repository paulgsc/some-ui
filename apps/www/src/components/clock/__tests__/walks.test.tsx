/**
 * @vitest-environment jsdom
 *
 * The redesign's acceptance walkthroughs for Today (#3939, from Codex's
 * clock-acceptance-walkthroughs), run through the real correction sheet onto
 * the phone's stored records, with a fixture clock:
 *
 * - **Walk A, the recovery at step 5:** two reports, In bed and On shift.
 *   In bed doesn't run to the shift; a guess's review cancelled writes
 *   nothing, and one saved for part of the guess adds exactly one entry.
 * - **Walk B, a known shared boundary:** moving Waiting's start moves
 *   Lunch's end with it and adds nothing; keeping Lunch's end leaves the
 *   minutes between not said (C2322); Cancel writes nothing.
 *
 * The app's modes tree has no "parked lunch" or "waiting parked" layer (the
 * Now port's), so Lunch is a report said with its note and Waiting is the
 * car dialled. Its time select steps by five minutes (#3935), so Walk B's
 * 12:23 → 12:24 runs as 12:23 → 12:25.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { at, facts } from "@/lib/clock/__tests__/world"
import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import { askOf } from "@/lib/clock/correct"
import type { DayView, Stamp } from "@/lib/clock/day"
import { checkInRecord, dayView, modeRecord, planToKeep } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import type * as Records from "@/lib/clock/records"
import { instantOf, timeOf } from "@/lib/clock/time"
import { reviewBlock, timesheetOf } from "@/lib/clock/timesheet"
import type { Minute } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import type * as Correcting from "@/components/clock/correct-sheet"

const W = CLOCK_WORDS
const MON = 0
/** A day with no shift, so Walk B's gap is not the shift's. */
const SAT = 5

let M: {
  readonly CorrectSheet: typeof Correcting.CorrectSheet
  readonly clockRecords: typeof Records.clockRecords
  readonly keepClockRecord: typeof Records.keepClockRecord
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  const records = await import("@/lib/clock/records")
  M = {
    CorrectSheet: (await import("@/components/clock/correct-sheet"))
      .CorrectSheet,
    clockRecords: records.clockRecords,
    keepClockRecord: records.keepClockRecord,
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const stamp = (now: Minute, id: string): Stamp => ({
  now,
  id,
  at: instantOf(now).toISOString(),
})

/** Keeps `records` on the phone and sets the clock to `now`. */
function seed(records: ReadonlyArray<ClockRecord>, now: Minute): void {
  vi.useFakeTimers({ toFake: ["Date"], now: instantOf(now) })
  for (const r of records) M.keepClockRecord(r)
}

/**
 * `day` as the phone's records show it at `now`: its plan as kept there, if
 * one was, else made at 06:00.
 */
function dayAt(now: Minute, day = MON): DayView {
  const known = fold(M.clockRecords())
  const made = freeze(day, facts(), CLOCK_POLICY, at(day, 6))
  return dayView(
    day,
    {
      ...known,
      facts: facts(),
      planOn: (d) => known.planOn(d) ?? (d === day ? made : null),
    },
    now,
    CLOCK_POLICY
  )
}

const saidBlocks = (view: DayView): ReadonlyArray<Block> =>
  blocksOf(view).filter((b) => b.source === "said")

function openOn(view: DayView, block: Block): void {
  const ask = askOf(block, view)
  if (ask === null) throw new Error("nothing to ask")
  render(
    <M.CorrectSheet
      asking={{ block, ask }}
      view={view}
      onClose={cleanup}
      onSaved={vi.fn()}
    />
  )
}

const button = (name: string): HTMLElement =>
  screen.getByRole("button", { name })

function pick(label: string, value: Minute): void {
  for (const l of document.querySelectorAll("label")) {
    if (l.textContent !== label) continue
    const el = document.getElementById(l.htmlFor)
    if (el instanceof HTMLSelectElement)
      fireEvent.change(el, { target: { value: String(value) } })
  }
}

describe("Walk A: the recovery at step 5", () => {
  const NOW = at(MON, 8, 40)
  const records = (): ReadonlyArray<ClockRecord> => {
    const inBed = modeRecord(
      "home/wake/in-bed",
      { from: at(MON, 7) },
      [],
      stamp(at(MON, 7), "in-bed")
    )
    const shift = modeRecord(
      "work/working",
      { from: at(MON, 8, 35) },
      [inBed],
      stamp(at(MON, 8, 35), "shift")
    )
    return [inBed, shift]
  }

  it("has two reports, and In bed doesn't run on to the shift", () => {
    seed(records(), NOW)
    const said = saidBlocks(dayAt(NOW))
    expect(said.map((b) => b.label)).toEqual([
      W.dial.mode("home/wake/in-bed", SEED_TREE),
      W.dial.mode("work/working", SEED_TREE),
    ])
    expect(said[0]?.until).toBeLessThan(at(MON, 8, 35))
    expect(said[0]?.endUnconfirmed).toBe(true)
  })

  it("cancels a guess's review with nothing written, then saves just part of it", () => {
    seed(records(), NOW)
    const view = dayAt(NOW)
    const line = timesheetOf(view, view.world.happened.sensed).unconfirmed.find(
      (l) => l.from >= at(MON, 7) && l.until - l.from >= 30
    )
    if (line === undefined) throw new Error("a guess after In bed")
    const before = M.clockRecords()

    openOn(view, reviewBlock(line))
    expect(screen.getByText(W.correct.gapTitle)).toBeTruthy()
    fireEvent.click(button(W.correct.cancel))
    expect(M.clockRecords()).toEqual(before)

    openOn(view, reviewBlock(line))
    const from = line.from + 15
    pick(W.correct.from, from)
    pick(W.correct.to, from + 15)
    fireEvent.click(button(W.correct.save))
    const after = M.clockRecords()
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.slice(before.length).map((r) => [r.kind, r.body])).toEqual([
      ["check-in", expect.objectContaining({ from, until: from + 15 })],
    ])

    const next = dayAt(NOW)
    // The two reports as they were, and the new one: three, nothing else.
    expect(saidBlocks(next).map((b) => b.label)).toEqual([
      W.dial.mode("home/wake/in-bed", SEED_TREE),
      expect.any(String),
      W.dial.mode("work/working", SEED_TREE),
    ])
    // The rest of the guess stays unconfirmed, on both sides.
    const rest = timesheetOf(next, next.world.happened.sensed).unconfirmed
    expect(rest.some((l) => l.until === from)).toBe(true)
    expect(rest.some((l) => l.from === from + 15)).toBe(true)
  })
})

describe("Walk B: a known shared boundary", () => {
  const NOW = at(SAT, 12, 30)
  const LUNCH = at(SAT, 12)
  const WAIT = at(SAT, 12, 23)
  const MOVED = at(SAT, 12, 25)
  const records = (): ReadonlyArray<ClockRecord> => {
    // The day's plan kept as the app keeps it (it guesses nothing at noon).
    const plan = planToKeep([], CLOCK_POLICY, stamp(at(SAT, 6), "plan"))
    if (plan === null) throw new Error("a plan to keep")
    const lunch = checkInRecord(
      { kind: "other", since: LUNCH, note: "Lunch", via: "tap" },
      [plan],
      stamp(LUNCH, "lunch")
    )
    const waiting = modeRecord(
      "car",
      { from: WAIT },
      [plan, lunch],
      stamp(WAIT, "waiting")
    )
    return [plan, lunch, waiting]
  }
  const waitingBlock = (view: DayView): Block => {
    const b = saidBlocks(view).find(
      (x) => x.label === W.dial.mode("car", SEED_TREE)
    )
    if (b === undefined) throw new Error("Waiting is said")
    return b
  }

  it("moves Lunch's end with Waiting's start, and adds no entry", () => {
    seed(records(), NOW)
    const before = M.clockRecords().length
    openOn(dayAt(NOW, SAT), waitingBlock(dayAt(NOW, SAT)))
    pick(W.correct.from, MOVED)
    expect(
      screen.getByText(
        `Something else (Lunch) now ends at ${timeOf(MOVED)}, where this starts. No new entry.`
      )
    ).toBeTruthy()
    fireEvent.click(button(W.correct.save))
    // One record: the edit in Waiting's place.
    expect(
      M.clockRecords()
        .slice(before)
        .map((r) => r.kind)
    ).toEqual(["mode"])
    const said = saidBlocks(dayAt(NOW, SAT))
    expect(said.map((b) => [b.from, b.until])).toEqual([
      [LUNCH, MOVED],
      [MOVED, expect.any(Number)],
    ])
  })

  it("keeps Lunch's end when asked, leaving the minutes between not said", () => {
    seed(records(), NOW)
    openOn(dayAt(NOW, SAT), waitingBlock(dayAt(NOW, SAT)))
    pick(W.correct.from, MOVED)
    const lunch = dayAt(NOW, SAT).world.happened.checkIns.find(
      (c) => c.note === "Lunch"
    )
    if (lunch === undefined) throw new Error("Lunch is said")
    fireEvent.click(button(W.correct.keepEnd(lunch, timeOf(WAIT), SEED_TREE)))
    expect(
      screen.getByText(
        W.correct.keptEnd(lunch, timeOf(WAIT), timeOf(MOVED), SEED_TREE)
      )
    ).toBeTruthy()
    fireEvent.click(button(W.correct.save))
    const view = dayAt(NOW, SAT)
    expect(saidBlocks(view).map((b) => [b.from, b.until])).toEqual([
      [LUNCH, WAIT],
      [MOVED, expect.any(Number)],
    ])
    expect(blocksOf(view).find((b) => b.from === WAIT)).toMatchObject({
      source: "not-said",
      until: MOVED,
    })
  })

  it("writes nothing when a draft is cancelled", () => {
    seed(records(), NOW)
    const before = M.clockRecords()
    openOn(dayAt(NOW, SAT), waitingBlock(dayAt(NOW, SAT)))
    pick(W.correct.from, MOVED)
    fireEvent.click(button(W.correct.cancel))
    expect(M.clockRecords()).toEqual(before)
  })
})

describe("RDB1 in the sheet: a note given on a task dialled (#3955)", () => {
  const NOW = at(5, 12)
  const meal = (
    records: Array<ClockRecord>,
    day: number,
    minutes?: number
  ): void => {
    const from = at(day, day === 4 ? 7 : 5)
    records.push(
      modeRecord(
        "home/eat",
        { from, ...(minutes === undefined ? {} : { until: from + minutes }) },
        records,
        stamp(minutes === undefined ? from : at(day, 23), `meal-${String(day)}`)
      )
    )
  }

  it("previews what saving it as a check-in moves, before the save", () => {
    const records: Array<ClockRecord> = []
    // Meals of 30, 240, 240 and 30 minutes: the usual length is 30, so
    // Today cuts the 4th's meal at 7:30. Given a note, the 3rd's meal is
    // saved as a check-in, no longer the task, and the usual length is 240.
    meal(records, 0, 30)
    meal(records, 1, 240)
    meal(records, 2, 240)
    meal(records, 3, 30)
    meal(records, 4)
    records.push(
      checkInRecord(
        { kind: "leisure", since: at(4, 9), note: "", via: "tap" },
        records,
        stamp(at(4, 9), "leisure")
      )
    )
    seed(records, NOW)
    const view = dayAt(NOW, 3)
    const block = saidBlocks(view).find((b) => b.from === at(3, 5))
    if (block === undefined) throw new Error("the 3rd's meal is said")
    openOn(view, block)
    const lifted = `Today now shows ${W.dial.mode("home/eat", SEED_TREE)} to ${timeOf(at(4, 9))}, no longer only to ${timeOf(at(4, 7, 30))}. No new entry.`
    expect(screen.queryByText(lifted)).toBeNull()
    const note = document.getElementById("clock-correct-note")
    if (note === null) throw new Error("the note field")
    fireEvent.change(note, { target: { value: "lunch" } })
    expect(screen.getByText(lifted)).toBeTruthy()
  })
})
