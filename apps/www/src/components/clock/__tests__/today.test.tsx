/**
 * @vitest-environment jsdom
 *
 * Today keeps the day's plan once, the first time Clock opens the day
 * (C1755), through its effect as the app mounts it (StrictMode runs it
 * twice); and when the phone won't keep it, Today says so rather than claim
 * no plan was made.
 */
import { StrictMode } from "react"
import { ThemeProvider } from "@/providers/theme"
import { act, cleanup, render, screen } from "@testing-library/react"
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
