/**
 * @vitest-environment jsdom
 *
 * Clock's Facts (#3708, CLK5), through its sheets onto the phone's records:
 * a day's shift given and a day marked off (CLK12), and an appointment added
 * with what it does said first, then removed (C1757).
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as Records from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import { DAY, dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import type * as FactsScreen from "@/components/clock/facts"

const W = CLOCK_WORDS

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly ClockFacts: typeof FactsScreen.ClockFacts
  readonly clockRecords: typeof Records.clockRecords
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  M = {
    ClockFacts: (await import("@/components/clock/facts")).ClockFacts,
    clockRecords: (await import("@/lib/clock/records")).clockRecords,
  }
})
afterEach(cleanup)

const mount = async (): Promise<void> => {
  render(<M.ClockFacts />)
  await act(() => Promise.resolve())
}

const button = (name: string | RegExp): HTMLElement =>
  screen.getByRole("button", { name })

const shifts = (): HTMLElement =>
  screen.getByRole("region", { name: W.facts.shifts })

describe("CLF5: Facts gives a day's shift or marks it off", () => {
  it("gives today's shift as offered, then marks it off", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    expect(today.textContent).toContain(W.facts.off)
    fireEvent.click(today)
    fireEvent.click(button(W.shiftSheet.save))
    expect(screen.getByText(W.shiftSheet.saved(W.day.today))).toBeTruthy()
    expect(M.clockRecords().map((r) => [r.kind, r.body])).toEqual([
      ["shift", expect.objectContaining({ source: "corrected" })],
    ])
    expect(today.textContent).toContain("09:00–17:00")
    fireEvent.click(today)
    fireEvent.click(button(W.shiftSheet.off))
    expect(M.clockRecords().at(-1)?.body).toEqual({ off: true })
    expect(today.textContent).toContain(W.facts.off)
  })

  it("an overnight shift from the afternoon before says so on its row (CLK13)", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    fireEvent.click(today)
    const midnight = dayOf(minuteOf(new Date())) * DAY
    fireEvent.change(screen.getByLabelText(W.shiftSheet.start), {
      target: { value: String(midnight - 8 * 60) },
    })
    fireEvent.change(screen.getByLabelText(W.shiftSheet.end), {
      target: { value: String(midnight + 4 * 60) },
    })
    fireEvent.click(button(W.shiftSheet.save))
    expect(today.textContent).toContain(W.time("16:00", true))
    expect(today.textContent).toContain("04:00")
  })

  it("a shift ending at midnight says it ends the next day", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    fireEvent.click(today)
    const midnight = dayOf(minuteOf(new Date())) * DAY
    fireEvent.change(screen.getByLabelText(W.shiftSheet.start), {
      target: { value: String(midnight + 16 * 60) },
    })
    fireEvent.change(screen.getByLabelText(W.shiftSheet.end), {
      target: { value: String(midnight + DAY) },
    })
    fireEvent.click(button(W.shiftSheet.save))
    expect(today.textContent).toContain(W.time("00:00", false, true))
  })

  it("an end before the start can't be saved, and says why", async () => {
    await mount()
    fireEvent.click(
      within(shifts()).getByRole("button", {
        name: new RegExp(`^${W.day.today}`),
      })
    )
    const end = screen.getByLabelText<HTMLSelectElement>(W.shiftSheet.end)
    const start = screen.getByLabelText<HTMLSelectElement>(W.shiftSheet.start)
    fireEvent.change(end, { target: { value: start.value } })
    expect(button(W.shiftSheet.save).hasAttribute("disabled")).toBe(true)
    expect(
      screen.getByText(W.eventSheet.effect({ k: "empty" }, () => ""))
    ).toBeTruthy()
  })
})

describe("CLF6: an appointment is added with what it does said first, removed, and can be put back", () => {
  it("adds tomorrow's dentist, says it takes the day, removes it, then puts it back", async () => {
    await mount()
    fireEvent.click(button(W.facts.add))
    fireEvent.change(screen.getByLabelText(W.eventSheet.what), {
      target: { value: "Dentist" },
    })
    expect(screen.getByText(/rest of that day/)).toBeTruthy()
    fireEvent.click(button(W.eventSheet.add))
    expect(screen.getByText(W.eventSheet.added(W.day.tomorrow))).toBeTruthy()
    const events = screen.getByRole("region", { name: W.facts.events })
    expect(within(events).getByText("Dentist")).toBeTruthy()
    fireEvent.click(
      within(events).getByRole("button", {
        name: W.facts.removeOne("Dentist"),
      })
    )
    expect(within(events).queryByText("Dentist")).toBeNull()
    expect(screen.getByText(W.facts.removed("Dentist"))).toBeTruthy()
    fireEvent.click(button(W.facts.undo))
    expect(within(events).getByText("Dentist")).toBeTruthy()
    expect(screen.getByText(W.facts.restored("Dentist"))).toBeTruthy()
    expect(M.clockRecords().map((r) => r.kind)).toEqual([
      "event",
      "event",
      "event",
    ])
  })
})
