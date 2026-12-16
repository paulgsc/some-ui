/**
 * @vitest-environment jsdom
 *
 * Here's what I heard (CLK9): home's rows as lines to tick, what it left
 * unread said as such, nothing kept unless ticked, a line missing a piece
 * kept only once it is given, and a refusal leaving the rest as given.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { DayHearing } from "@/lib/clock/day-hearing"
import type { Offer } from "@/lib/clock/heard-day"
import { DAY } from "@/lib/clock/types"
import { CLOCK_FULL, CLOCK_WORDS } from "@/lib/clock/words"
import { HeardSheet } from "@/components/clock/heard-sheet"

const keeping: {
  next: string
  kept: Array<unknown>
  marked: Array<[string, string]>
} = vi.hoisted(() => ({ next: "kept", kept: [], marked: [] }))

vi.mock("@/lib/clock/keeping", () => ({
  keepHeard: (ready: unknown): string => {
    if (keeping.next === "kept") keeping.kept.push(ready)
    return keeping.next
  },
}))
vi.mock("@/lib/clock/heard-kept", () => ({
  markKept: (take: string, row: string): void => {
    keeping.marked.push([take, row])
  },
}))

const S = CLOCK_WORDS.said
const TUE = 1
const at = (hh: number, mm = 0): number => TUE * DAY + hh * 60 + mm

const SLEEP: Offer = {
  id: "1",
  words: "Slept till half six",
  draft: { k: "span", kind: "sleep", from: null, until: at(6, 30) },
}
const SHIFT: Offer = {
  id: "2",
  words: "Work ran eight to four thirty",
  draft: { k: "shift", day: TUE, span: { from: at(8), until: at(16, 30) } },
}
const HEARD: DayHearing = {
  k: "heard",
  offers: [SLEEP, SHIFT],
  unread: ["napped from two to three"],
}

beforeEach(() => {
  keeping.next = "kept"
  keeping.kept = []
  keeping.marked = []
})
afterEach(cleanup)

function open(
  hearing: DayHearing | undefined,
  kept: ReadonlySet<string> = new Set(),
  onAskAgain = vi.fn()
): { saved: ReturnType<typeof vi.fn>; onAskAgain: ReturnType<typeof vi.fn> } {
  const saved = vi.fn()
  render(
    <HeardSheet
      take="d1"
      day={TUE}
      hearing={hearing}
      kept={kept}
      onAskAgain={onAskAgain}
      onClose={vi.fn()}
      onSaved={saved}
    />
  )
  return { saved, onAskAgain }
}

const ticks = (): Array<HTMLInputElement> =>
  screen.getAllByRole("checkbox", { name: S.tick })

const tick = (i: number): HTMLInputElement => {
  const box = ticks().at(i)
  if (box === undefined) throw new Error(`no line ${String(i)}`)
  return box
}

const save = (): void => {
  fireEvent.click(screen.getByRole("button", { name: CLOCK_WORDS.fill.save }))
}

describe("CLK9: home's rows, offered back", () => {
  it("shows each row with its words, and what home didn't catch", () => {
    open(HEARD)
    expect(screen.getByText(S.span("Sleep", null, "6:30 AM"))).toBeTruthy()
    expect(screen.getByText(S.shift("8:00 AM", "4:30 PM"))).toBeTruthy()
    expect(screen.getByText("“Slept till half six”")).toBeTruthy()
    expect(screen.getByText(S.unread)).toBeTruthy()
    expect(screen.getByText("“napped from two to three”")).toBeTruthy()
  })

  it("keeps nothing unticked", () => {
    const { saved } = open(HEARD)
    save()
    expect(keeping.kept).toEqual([])
    expect(saved).toHaveBeenCalledWith(S.saved(0))
  })

  it("keeps a ticked complete row and marks it kept", () => {
    const { saved } = open(HEARD)
    fireEvent.click(tick(1))
    save()
    expect(keeping.kept).toEqual([
      { k: "shift", day: TUE, span: { from: at(8), until: at(16, 30) } },
    ])
    expect(keeping.marked).toEqual([["d1", "2"]])
    expect(saved).toHaveBeenCalledWith(S.saved(1))
  })

  it("keeps a row missing its start only once the owner gives it", () => {
    open(HEARD)
    fireEvent.click(tick(0))
    save()
    expect(keeping.kept).toEqual([])
    expect(screen.getByRole("alert").textContent).toBe(S.unsaved(0, 1))
    fireEvent.click(screen.getByRole("button", { name: S.from }))
    fireEvent.change(screen.getByLabelText(S.from), {
      target: { value: String(at(0)) },
    })
    save()
    expect(keeping.kept).toEqual([
      {
        k: "span",
        answer: {
          kind: "sleep",
          since: at(0),
          until: at(6, 30),
          note: "Slept till half six",
          via: "voice",
        },
      },
    ])
  })

  it("leaves out a row already kept from the same take", () => {
    open(HEARD, new Set(["2"]))
    expect(ticks()).toHaveLength(1)
    expect(screen.queryByText(S.shift("8:00 AM", "4:30 PM"))).toBeNull()
  })

  it("keeps what it can and says why when the phone refuses, the row staying ticked", () => {
    keeping.next = "full"
    const { saved } = open(HEARD)
    fireEvent.click(tick(1))
    save()
    expect(saved).not.toHaveBeenCalled()
    expect(keeping.marked).toEqual([])
    // Clock full, with why nothing makes room (KEY1).
    expect(screen.getByRole("alert").textContent).toBe(
      `${CLOCK_WORDS.notKept("full")}${CLOCK_FULL.wayOut.why}`
    )
    expect(tick(1).checked).toBe(true)
  })
})

describe("CLK9: while home's reading isn't rows", () => {
  it.each([
    [{ k: "waiting" } as const, S.waiting, false],
    [{ k: "unheard" } as const, S.unheard, false],
    [{ k: "held" } as const, S.held, true],
    [{ k: "going" } as const, S.going, true],
    [{ k: "failed" } as const, S.failed, true],
  ])(
    "%o says so, and offers Ask again only when it may",
    (hearing, line, again) => {
      const { onAskAgain } = open(hearing)
      expect(screen.getByText(line)).toBeTruthy()
      const ask = screen.queryByRole("button", { name: S.askAgain })
      expect(ask !== null).toBe(again)
      if (ask !== null) {
        fireEvent.click(ask)
        expect(onAskAgain).toHaveBeenCalled()
      }
    }
  )
})

describe("CLK9: a line whose times end before they start says so, and can be put right", () => {
  it("a start picked after the end says to check the times, not that a piece is missing", () => {
    open(HEARD)
    fireEvent.click(screen.getByRole("button", { name: S.from }))
    fireEvent.change(screen.getByLabelText(S.from), {
      target: { value: String(at(8)) },
    })
    expect(screen.getByText(S.order)).toBeTruthy()
    expect(screen.queryByText(S.needs)).toBeNull()
  })

  it("a line home gave whole but out of order offers both times, and keeps once put right", () => {
    const backwards: Offer = {
      id: "3",
      words: "worked from eleven till seven",
      draft: { k: "shift", day: TUE, span: { from: at(23), until: at(7) } },
    }
    open({ k: "heard", offers: [backwards], unread: [] })
    expect(screen.getByText(S.order)).toBeTruthy()
    // Ended the next morning: 07:00 Wednesday is offered, as said.
    fireEvent.change(screen.getByLabelText(S.until), {
      target: { value: String(at(24 + 7)) },
    })
    fireEvent.click(tick(0))
    save()
    expect(keeping.kept).toEqual([
      { k: "shift", day: TUE, span: { from: at(23), until: at(24 + 7) } },
    ])
  })
})
