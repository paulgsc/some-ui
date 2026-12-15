/**
 * @vitest-environment jsdom
 *
 * Today keeps the day's plan once, the first time Clock opens the day
 * (C1755), through its effect as the app mounts it (StrictMode runs it
 * twice); and when the phone won't keep it, Today says so rather than claim
 * no plan was made. It lists the sensed place and Clock's guesses apart
 * from what was said (RD2), and a guess's review writes nothing on Cancel.
 */
import { StrictMode } from "react"
import { ThemeProvider } from "@/providers/theme"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as Records from "@/lib/clock/records"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { ClockTimesheet } from "@/components/clock"

const store = vi.hoisted(() => ({ refuse: false }))

vi.mock("@/lib/clock/records", async (importOriginal) => {
  const real = await importOriginal<typeof Records>()
  return {
    ...real,
    keepClockRecord: (
      ...args: Parameters<typeof real.keepClockRecord>
    ): ReturnType<typeof real.keepClockRecord> =>
      store.refuse ? "unwritable" : real.keepClockRecord(...args),
  }
})

beforeEach(() => {
  localStorage.clear()
  store.refuse = false
})
afterEach(cleanup)

const mount = async (): Promise<void> => {
  render(
    <StrictMode>
      <ThemeProvider>
        <ClockTimesheet offset={0} onOffset={vi.fn()} onNow={vi.fn()} />
      </ThemeProvider>
    </StrictMode>
  )
  await act(() => Promise.resolve())
}

describe("CLT3: today's plan is kept once, the first time Clock opens the day", () => {
  it("says the phone couldn't keep it, never that no plan was made", async () => {
    store.refuse = true
    await mount()
    expect(screen.getByText(CLOCK_WORDS.plan.refused)).toBeTruthy()
    expect(screen.queryByText(CLOCK_WORDS.plan.none)).toBeNull()
  })

  // Order matters: the records' snapshot is module state that clearing
  // storage doesn't reach, so a plan kept here would show in the refusal test.
  it("keeps one plan however often the screen mounts", async () => {
    const { clockRecords } = await import("@/lib/clock/records")
    await mount()
    cleanup()
    await mount()
    expect(clockRecords().filter((r) => r.kind === "plan")).toHaveLength(1)
  })
})

describe("RD2: Today keeps the sensed place and Clock's guess apart from the record", () => {
  // 21:00 on a Monday: the day has the plan's guesses before now, and in
  // the first test the car's Bluetooth was connected from 6:35 to 7:04.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 14, 21) })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const seedCar = async (): Promise<void> => {
    const { keepClockRecord } = await import("@/lib/clock/records")
    const { sensedRecord } = await import("@/lib/clock/day")
    const { minuteOf } = await import("@/lib/clock/time")
    const morning = (hh: number, mm: number): number =>
      minuteOf(new Date(2026, 11, 14, hh, mm))
    keepClockRecord(
      sensedRecord(
        {
          sensor: "bluetooth",
          span: { from: morning(6, 35), until: morning(7, 4) },
        },
        [],
        { id: "car", at: "2026-12-14T15:04:00.000Z", now: morning(7, 4) }
      )
    )
  }

  it("lists the car as a place, not an activity, and the guesses in their own list", async () => {
    await seedCar()
    await mount()
    expect(screen.getByText(CLOCK_WORDS.timeline.place("car"))).toBeTruthy()
    expect(
      screen.getByText(CLOCK_WORDS.timeline.placeAbout("car", false))
    ).toBeTruthy()
    expect(
      screen.getByRole("region", { name: CLOCK_WORDS.timeline.unconfirmed })
    ).toBeTruthy()
    expect(
      screen.getAllByText(CLOCK_WORDS.timeline.notSaid).length
    ).toBeGreaterThan(0)
    expect(screen.queryByText(CLOCK_WORDS.source("said"))).toBeNull()
  })

  it("opens a guess's review on its own time, and Cancel writes nothing", async () => {
    const { clockRecords } = await import("@/lib/clock/records")
    await mount()
    const before = clockRecords().length
    const review = screen.getAllByRole("button", { name: /^Review / }).at(0)
    if (review === undefined) throw new Error("a guess to review")
    act(() => {
      fireEvent.click(review)
    })
    expect(screen.getByText(CLOCK_WORDS.correct.gapTitle)).toBeTruthy()
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: CLOCK_WORDS.correct.cancel })
      )
    })
    expect(screen.queryByText(CLOCK_WORDS.correct.gapTitle)).toBeNull()
    expect(clockRecords()).toHaveLength(before)
  })
})
