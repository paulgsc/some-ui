/**
 * @vitest-environment jsdom
 *
 * Today opens on the Now face alone: the place in the header opens the dial
 * at its places, and the header's icons go to the Timesheet and to what
 * Clock learned. Opening it keeps today's plan, as the Timesheet does.
 */
import { ThemeProvider } from "@/providers/theme"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clockRecords } from "@/lib/clock/records"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { ClockNow } from "@/components/clock/now"

const W = CLOCK_WORDS

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const mount = async (): Promise<{
  timesheet: ReturnType<typeof vi.fn>
  learned: ReturnType<typeof vi.fn>
}> => {
  const timesheet = vi.fn()
  const learned = vi.fn()
  render(
    <ThemeProvider>
      <ClockNow onTimesheet={timesheet} onLearned={learned} />
    </ThemeProvider>
  )
  await act(() => Promise.resolve())
  return { timesheet, learned }
}

describe("CLL4: Today is the Now face, and the place opens the dial", () => {
  it("draws the face, with no timeline", async () => {
    await mount()
    expect(screen.getByRole("region", { name: W.now.face })).toBeTruthy()
    expect(screen.queryByLabelText(W.timeline.label)).toBeNull()
    // The hub is read as words, not hidden inside an image's label.
    expect(
      within(screen.getByRole("region", { name: W.now.face })).getByText(
        W.now.nothing
      )
    ).toBeTruthy()
  })

  it("opens the dial at the places from the header", async () => {
    await mount()
    fireEvent.click(screen.getByRole("button", { name: W.now.change }))
    expect(screen.getByText(W.dial.title)).toBeTruthy()
    expect(screen.getByText(W.dial.places)).toBeTruthy()
  })

  it("goes to the Timesheet and to what Clock learned", async () => {
    const { timesheet, learned } = await mount()
    fireEvent.click(screen.getByRole("button", { name: W.now.timesheet }))
    fireEvent.click(screen.getByRole("button", { name: W.now.learned }))
    expect(timesheet).toHaveBeenCalledOnce()
    expect(learned).toHaveBeenCalledOnce()
  })

  it("keeps today's plan the first time it opens", async () => {
    await mount()
    expect(clockRecords().some((r) => r.kind === "plan")).toBe(true)
  })
})
