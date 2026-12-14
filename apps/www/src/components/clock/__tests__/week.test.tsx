/**
 * @vitest-environment jsdom
 *
 * Clock's Week (#3708, CLK5): seven days of 24 hours, each hour saying what's
 * there when tapped, and each day's name opening it on Today while Today
 * reaches it.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CLOCK_WORDS } from "@/lib/clock/words"
import { ClockWeek } from "@/components/clock/week"

afterEach(cleanup)

/** The week's seven day buttons, named by their date. */
const dayButtons = (): Array<HTMLElement> =>
  screen
    .getAllByRole("button")
    .filter(
      (b) => b.textContent !== "" && b.getAttribute("aria-label") !== null
    )
    .filter((b) => !/\d:00 [AP]M: /.test(b.getAttribute("aria-label") ?? ""))
    .slice(0, 7)

const mount = async (
  offset: number,
  onDay = vi.fn()
): Promise<ReturnType<typeof vi.fn>> => {
  render(<ClockWeek offset={offset} onOffset={vi.fn()} onDay={onDay} />)
  await act(() => Promise.resolve())
  return onDay
}

describe("CLW3: the Week says what each hour holds, and opens a day on Today", () => {
  it("names each day by its date, all seven", async () => {
    await mount(0)
    const days = dayButtons()
    expect(days).toHaveLength(7)
    expect(new Set(days.map((b) => b.getAttribute("aria-label"))).size).toBe(7)
  })

  it("draws 7 days of 24 hours, and a tapped hour says what's there", async () => {
    await mount(0)
    const hours = screen
      .getAllByRole("button")
      .filter((b) => /\d:00 [AP]M: /.test(b.getAttribute("aria-label") ?? ""))
    expect(hours).toHaveLength(7 * 24)
    expect(screen.getByText(CLOCK_WORDS.week.tapHour)).toBeTruthy()
    const first = hours.at(0)
    if (first === undefined) throw new Error("no hours")
    fireEvent.click(first)
    expect(
      screen.getByText(first.getAttribute("aria-label") ?? "missing")
    ).toBeTruthy()
  })

  it("names every look in its key", async () => {
    await mount(0)
    const key = screen.getByRole("region", { name: CLOCK_WORDS.week.key })
    for (const look of [
      "practice",
      "said",
      "fact",
      "guess",
      "planned",
      "skipped",
      "not-said",
      "free",
    ] as const)
      expect(key.textContent).toContain(CLOCK_WORDS.week.look(look))
  })

  it("opens a day of this week on Today by its offset from today", async () => {
    const onDay = await mount(0)
    const days = dayButtons()
    const open = days.find((b) => !b.hasAttribute("disabled"))
    if (open === undefined) throw new Error("no day opens")
    fireEvent.click(open)
    expect(onDay).toHaveBeenCalledOnce()
    const offset: unknown = onDay.mock.calls.at(0)?.at(0)
    expect(typeof offset === "number" && Math.abs(offset) <= 6).toBe(true)
  })

  it("next week's days past Today's reach don't open", async () => {
    await mount(1)
    const days = dayButtons()
    expect(days.some((b) => b.hasAttribute("disabled"))).toBe(true)
  })
})
