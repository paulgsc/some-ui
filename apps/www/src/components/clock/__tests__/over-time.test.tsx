/**
 * @vitest-environment jsdom
 *
 * Clock's Over time (#3708, CLK5): nothing before Clock keeps a plan, then
 * each week from the one before, "Before" first.
 */
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { CLOCK_WORDS } from "@/lib/clock/words"
import type * as OverTime from "@/components/clock/over-time"

const W = CLOCK_WORDS.overTime

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly ClockOverTime: typeof OverTime.ClockOverTime
  readonly keepTodaysPlan: () => void
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  M = {
    ClockOverTime: (await import("@/components/clock/over-time")).ClockOverTime,
    keepTodaysPlan: (await import("@/lib/clock/today")).keepTodaysPlan,
  }
})
afterEach(cleanup)

const mount = async (): Promise<void> => {
  render(<M.ClockOverTime />)
  await act(() => Promise.resolve())
}

describe("CLV2: Over time shows weeks once Clock has kept a plan", () => {
  it("says nothing is here yet before any plan", async () => {
    await mount()
    expect(screen.getByText(W.none)).toBeTruthy()
  })

  it("shows the week before, then this week, once today's plan is kept", async () => {
    M.keepTodaysPlan()
    await mount()
    expect(screen.queryByText(W.none)).toBeNull()
    const weeks = screen
      .getAllByRole("listitem")
      .filter(
        (li) =>
          li.textContent.startsWith(W.before) === true ||
          li.textContent.startsWith("Week of") === true
      )
    expect(weeks.map((li) => li.textContent.startsWith(W.before))).toEqual([
      true,
      false,
    ])
  })
})
