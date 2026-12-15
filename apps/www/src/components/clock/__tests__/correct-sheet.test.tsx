/**
 * @vitest-environment jsdom
 *
 * Correcting the day (#3707, CLK4), through its sheets onto the phone's
 * records: what a save keeps, that a refusal keeps what was typed, and that
 * Fill in keeps nothing that isn't ticked.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { at, facts } from "@/lib/clock/__tests__/world"
import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import type { Ask } from "@/lib/clock/correct"
import { askOf, fillLines } from "@/lib/clock/correct"
import type { DayView, Stamp } from "@/lib/clock/day"
import { dayView, modeRecord } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type * as Records from "@/lib/clock/records"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import type * as Correcting from "@/components/clock/correct-sheet"
import type * as Filling from "@/components/clock/fill-sheet"

const W = CLOCK_WORDS
const MON = 0
const NOW = at(MON, 21)

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly CorrectSheet: typeof Correcting.CorrectSheet
  readonly FillSheet: typeof Filling.FillSheet
  readonly clockRecords: typeof Records.clockRecords
}

beforeEach(async () => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.resetModules()
  M = {
    CorrectSheet: (await import("@/components/clock/correct-sheet"))
      .CorrectSheet,
    FillSheet: (await import("@/components/clock/fill-sheet")).FillSheet,
    clockRecords: (await import("@/lib/clock/records")).clockRecords,
  }
})
afterEach(cleanup)

/** Monday at 21:00 with `records` kept, its plan made at 06:00. */
function monday(known: Known = fold([]), now: Minute = NOW): DayView {
  const kept = freeze(MON, facts(), CLOCK_POLICY, at(MON, 6))
  return dayView(
    MON,
    { ...known, facts: facts(), planOn: () => kept },
    now,
    CLOCK_POLICY
  )
}

function tap(view: DayView, m: Minute): { block: Block; ask: Ask } {
  const block = blocksOf(view).find((b) => b.from <= m && m < b.until)
  const ask = block === undefined ? null : askOf(block, view)
  if (block === undefined || ask === null) throw new Error("nothing to ask")
  return { block, ask }
}

function open(view: DayView, m: Minute): ReturnType<typeof vi.fn> {
  const onSaved = vi.fn()
  render(
    <M.CorrectSheet
      asking={tap(view, m)}
      view={view}
      onClose={vi.fn()}
      onSaved={onSaved}
    />
  )
  return onSaved
}

const button = (name: string): HTMLElement =>
  screen.getByRole("button", { name })

/**
 * The time selects a label names, found from the labels themselves.
 * `getByLabelText` reads every element's `labels`, which jsdom works out
 * afresh after each render, at a cost that grows with the time options a
 * sheet draws; under CI load that ran past the test timeout (CLC9). CST1:
 * these helpers never read `labels`, so finding a select costs the same
 * however many lines a sheet holds.
 */
function selects(label: string): Array<HTMLSelectElement> {
  const out: Array<HTMLSelectElement> = []
  for (const l of document.querySelectorAll("label")) {
    if (l.textContent !== label) continue
    const el = document.getElementById(l.htmlFor)
    if (el instanceof HTMLSelectElement) out.push(el)
  }
  return out
}

/** The one time select a label names. */
function select(label: string): HTMLSelectElement {
  const found = selects(label)
  const one = found.at(0)
  if (found.length !== 1 || one === undefined)
    throw new Error(`not one select labelled ${label}`)
  return one
}

const pick = (label: string, value: Minute): void => {
  fireEvent.change(select(label), {
    target: { value: String(value) },
  })
}

describe("CLK13: an overnight shift is corrected from its second day, its start the afternoon before", () => {
  it("From reaches a 16:00 start when the 16:00–04:00 shift is tapped the next morning", () => {
    const TUE = MON + 1
    const overnight = facts({
      shiftOn: (day) =>
        day === MON
          ? { from: at(MON, 16), until: at(TUE, 4), source: "timesheet" }
          : null,
    })
    const view = dayView(
      TUE,
      { ...fold([]), facts: overnight, planOn: () => null },
      at(TUE, 21),
      CLOCK_POLICY
    )
    open(view, at(TUE, 2))
    const from = select(W.correct.from)
    // Earlier than the start it holds: offered only as far back as the afternoon before.
    expect([...from.options].map((o) => Number(o.value))).toContain(at(MON, 15))
    pick(W.correct.from, at(MON, 16))
    pick(W.correct.to, at(TUE, 3))
    fireEvent.click(button(W.correct.save))
    expect(fold(M.clockRecords()).facts.shiftOn(MON)).toEqual({
      from: at(MON, 16),
      until: at(TUE, 3),
      source: "corrected",
    })
  })
})

describe("CLC7: What happened here? keeps what the owner gives, and says first what it changes", () => {
  it("Rest over the evening is a span said afterwards", () => {
    const saved = open(monday(), at(MON, 19))
    pick(W.correct.from, at(MON, 18))
    pick(W.correct.to, at(MON, 19, 30))
    fireEvent.click(button(W.kind("rest")))
    fireEvent.change(screen.getByLabelText(W.correct.note), {
      target: { value: "couch" },
    })
    fireEvent.click(button(W.correct.save))
    expect(saved).toHaveBeenCalledWith(
      W.correct.saved("Rest", "6:00 PM", "7:30 PM")
    )
    expect(M.clockRecords().map((r) => [r.kind, r.body])).toEqual([
      [
        "check-in",
        expect.objectContaining({
          from: at(MON, 18),
          until: at(MON, 19, 30),
          kind: "rest",
          note: "couch",
        }),
      ],
    ])
  })

  it("Work with new times over the shift corrects the day's shift, and says so before Save", () => {
    const saved = open(monday(), at(MON, 10))
    expect(screen.getByText(W.correct.shiftHint)).toBeTruthy()
    pick(W.correct.from, at(MON, 8))
    pick(W.correct.to, at(MON, 16, 30))
    expect(
      screen.getByText(
        W.correct.change(
          {
            k: "shift",
            span: { from: at(MON, 8), until: at(MON, 16, 30) },
          },
          timeOf,
          SEED_TREE
        )
      )
    ).toBeTruthy()
    fireEvent.click(button(W.correct.save))
    expect(saved).toHaveBeenCalledWith(
      W.correct.shiftSaved("8:00 AM", "4:30 PM")
    )
    expect(fold(M.clockRecords()).facts.shiftOn(MON)).toEqual({
      from: at(MON, 8),
      until: at(MON, 16, 30),
      source: "corrected",
    })
  })

  it("over a shift still running, it opens with the whole shift, so Save as offered keeps it whole", () => {
    open(monday(fold([]), at(MON, 12, 3)), at(MON, 10))
    expect(select(W.correct.to).value).toBe(String(at(MON, 17)))
    expect(screen.queryByLabelText(W.correct.note)).toBeNull()
    fireEvent.click(button(W.correct.save))
    expect(fold(M.clockRecords()).facts.shiftOn(MON)).toEqual({
      from: at(MON, 9),
      until: at(MON, 17),
      source: "corrected",
    })
  })

  it("a shift's end can move into the next morning", () => {
    open(monday(), at(MON, 10))
    const to = select(W.correct.to)
    const nextMorning = [...to.options].find(
      (o) => o.value === String(at(MON + 1, 6, 30))
    )
    expect(nextMorning?.textContent).toBe(W.time("6:30 AM", false, true))
  })

  it("an end before the start saves nothing, and says why", () => {
    open(monday(), at(MON, 19))
    pick(W.correct.from, at(MON, 20))
    pick(W.correct.to, at(MON, 19))
    expect(
      screen.getByText(W.correct.change({ k: "empty" }, timeOf, SEED_TREE))
    ).toBeTruthy()
    expect(button(W.correct.save).hasAttribute("disabled")).toBe(true)
  })

  it("keeps everything typed and says why when the phone can't save it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    const saved = open(monday(), at(MON, 19))
    fireEvent.click(button(W.kind("unknown")))
    fireEvent.change(screen.getByLabelText(W.correct.note), {
      target: { value: "no idea" },
    })
    fireEvent.click(button(W.correct.save))
    expect(saved).not.toHaveBeenCalled()
    expect(screen.getByRole("alert").textContent).toContain(
      W.notKept("unwritable")
    )
    expect(screen.getByLabelText<HTMLInputElement>(W.correct.note).value).toBe(
      "no idea"
    )
    expect(button(W.kind("unknown")).getAttribute("aria-pressed")).toBe("true")
  })
})

describe("CLC8: planned practice can be skipped with a reason, and the skip taken back", () => {
  /** Monday's first planned hour. */
  const plannedHour = (view: DayView): Minute => {
    const b = blocksOf(view).find((x) => x.kind === "practice")
    if (b === undefined) throw new Error("Monday plans no practice")
    return b.from
  }

  it("skipped from What happened here?, then undone", () => {
    const view = monday()
    const hour = plannedHour(view)
    const saved = open(view, hour)
    fireEvent.click(button(W.correct.skipInstead(W.practice("topik"))))
    fireEvent.click(button("Too tired"))
    fireEvent.click(button(W.skip.save))
    expect(saved).toHaveBeenCalledWith(W.skip.saved(W.practice("topik")))
    const skipped = monday(fold(M.clockRecords()))
    expect(fold(M.clockRecords()).happened.skips).toEqual([
      { hour, practice: "topik", why: "Too tired" },
    ])
    cleanup()
    const undone = open(skipped, hour)
    fireEvent.click(button(W.unskip.undo))
    expect(undone).toHaveBeenCalledWith(W.unskip.done)
    expect(fold(M.clockRecords()).happened.skips).toEqual([])
    expect(M.clockRecords()).toHaveLength(2)
  })
})

describe("CLC9: Fill in keeps only the lines ticked", () => {
  function fill(view: DayView): ReturnType<typeof vi.fn> {
    const onSaved = vi.fn()
    render(
      <M.FillSheet
        lines={fillLines(view)}
        view={view}
        onClose={vi.fn()}
        onSaved={onSaved}
      />
    )
    return onSaved
  }

  it("CST1: finds a sheet's time selects without reading any element's labels", () => {
    const labels = vi.spyOn(HTMLSelectElement.prototype, "labels", "get")
    fill(monday())
    const to = selects(W.correct.to)
    expect(to.length).toBe(fillLines(monday()).length)
    expect(selects(W.correct.from)).toHaveLength(to.length)
    expect(labels).not.toHaveBeenCalled()
    labels.mockRestore()
  })

  it("nothing ticked, nothing kept", () => {
    const saved = fill(monday())
    fireEvent.click(button(W.fill.save))
    expect(saved).toHaveBeenCalledWith(W.fill.saved(0))
    expect(M.clockRecords()).toEqual([])
  })

  it("a ticked line keeps only its own times, touching no guess beside it", () => {
    const view = monday()
    const lines = fillLines(view)
    const i = lines.findIndex(
      (l) => l.guess?.k === "guess" && l.until - l.from > 30
    )
    const first = lines.at(i)
    if (i < 0 || first === undefined) throw new Error("no guessed line")
    fill(view)
    const tick = screen.getAllByRole("checkbox", { name: W.fill.tick }).at(i)
    const to = selects(W.correct.to).at(i)
    if (tick === undefined || to === undefined) throw new Error("no lines")
    // Ended early: the rest of the guess is a same-kind guess beside it.
    fireEvent.change(to, { target: { value: String(first.until - 30) } })
    fireEvent.click(tick)
    fireEvent.click(button(W.fill.save))
    expect(M.clockRecords().map((r) => [r.kind, r.body])).toEqual([
      [
        "check-in",
        expect.objectContaining({ from: first.from, until: first.until - 30 }),
      ],
    ])
  })

  it("a ticked line that can't be kept stays, and says so", () => {
    const saved = fill(monday())
    const tick = screen.getAllByRole("checkbox", { name: W.fill.tick }).at(0)
    const from = selects(W.correct.from).at(0)
    const to = selects(W.correct.to).at(0)
    if (tick === undefined || from === undefined || to === undefined)
      throw new Error("no lines")
    fireEvent.change(from, { target: { value: to.value } })
    fireEvent.click(tick)
    fireEvent.click(button(W.fill.save))
    expect(saved).not.toHaveBeenCalled()
    expect(screen.getByRole("alert").textContent).toContain(
      W.fill.unsaved(0, 1)
    )
    expect(M.clockRecords()).toEqual([])
  })

  it("a gap ending now, between five-minute steps, shows its own end", () => {
    const now = at(MON, 21, 37)
    fill(monday(fold([]), now))
    const to = selects(W.correct.to).at(-1)
    expect(to?.value).toBe(String(now))
    expect(to?.selectedOptions[0]?.textContent).toBe("9:37 PM")
  })

  it("one line ticked keeps that line as its guess said", () => {
    const view = monday()
    const first = fillLines(view).at(0)
    const saved = fill(view)
    const tick = screen.getAllByRole("checkbox", { name: W.fill.tick }).at(0)
    if (tick === undefined || first === undefined) throw new Error("no lines")
    fireEvent.click(tick)
    fireEvent.click(button(W.fill.save))
    expect(saved).toHaveBeenCalledWith(W.fill.saved(1))
    expect(M.clockRecords().map((r) => r.kind)).toEqual(["check-in"])
    expect(M.clockRecords()[0]?.body).toMatchObject({
      from: first.from,
      until: first.until,
    })
  })
})

describe("CLRG1: a gap review opens at the gap's exact end", () => {
  it("ends the draft at a report that starts off the grid, and saves up to it", () => {
    const stamp = (now: Minute, id: string): Stamp => ({
      now,
      id,
      at: "2026-12-14T19:00:00.000Z",
    })
    const drive = modeRecord(
      "car",
      { from: at(MON, 6) },
      [],
      stamp(at(MON, 6), "d")
    )
    const next = modeRecord(
      "work/working",
      { from: at(MON, 8, 22) },
      [drive],
      stamp(at(MON, 8, 22), "n")
    )
    const view = monday(fold([drive, next]), at(MON, 9))
    const { block } = tap(view, at(MON, 8, 15))
    expect(block.source).toBe("not-said")
    // The block itself ends where the report starts (#3935), off the grid.
    expect(block.until).toBe(at(MON, 8, 22))
    open(view, at(MON, 8, 15))
    const save = button(W.correct.save)
    expect(save.hasAttribute("disabled")).toBe(false)
    fireEvent.click(save)
    const kept = M.clockRecords().filter((r) => r.kind === "check-in")
    expect(kept.map((r) => r.body)).toEqual([
      expect.objectContaining({ from: block.from, until: at(MON, 8, 22) }),
    ])
  })

  it("starts the gap after a short session, so a session never sits inside the draft", () => {
    const stamp = (now: Minute, id: string): Stamp => ({
      now,
      id,
      at: "2026-12-14T19:00:00.000Z",
    })
    const drive = modeRecord(
      "car",
      { from: at(MON, 6) },
      [],
      stamp(at(MON, 6), "d")
    )
    const next = modeRecord(
      "work/working",
      { from: at(MON, 8, 22) },
      [drive],
      stamp(at(MON, 8, 22), "n")
    )
    const known = fold([drive, next])
    const view = monday(
      {
        ...known,
        happened: {
          ...known.happened,
          recorded: [
            {
              from: at(MON, 7, 31),
              minutes: 2,
              practice: "topik",
              reached: "finished",
            },
          ],
        },
      },
      at(MON, 9)
    )
    const { block } = tap(view, at(MON, 8, 15))
    // The 7:31-7:33 session is a block of its own: the gap runs from its end
    // to the report at 8:22, so the draft holds nothing but the gap.
    expect(block).toMatchObject({ from: at(MON, 7, 33), until: at(MON, 8, 22) })
    open(view, at(MON, 8, 15))
    expect(select(W.correct.to).value).toBe(String(at(MON, 8, 22)))
    expect(button(W.correct.save).hasAttribute("disabled")).toBe(false)
  })
})
