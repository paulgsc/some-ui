/**
 * @vitest-environment jsdom
 *
 * A concern's limits on its page: each one's name, where it stands once
 * counted, and what happens at it; a count that failed says so.
 */
import { elsewhere } from "@some-ui/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import type * as LimitsModule from "@/lib/limits"
import type { LimitRow } from "@/lib/limits"
import { PHONE_LIMITS, WHAT_HAPPENS } from "@/lib/limits/words"
import { DeviceLimits } from "@/components/settings/device-limits"

vi.mock("@/lib/limits", async (actual): Promise<typeof LimitsModule> => {
  const real = await actual<typeof LimitsModule>()
  const { PHONE_LIMITS: words } = await import("@/lib/limits/words")
  const rows: ReadonlyArray<LimitRow> = [
    {
      id: "wordSets",
      concern: "phone",
      words: words.wordSets,
      unit: "count",
      sources: [],
      read: () => Promise.resolve({ kept: 12, limit: 50 }),
    },
    {
      id: "stops",
      concern: "phone",
      words: words.stops,
      unit: "count",
      sources: [],
      read: () => Promise.reject(new Error("unreadable")),
    },
    {
      id: "lensTakes",
      concern: "phone",
      words: words.lensTakes,
      unit: "count",
      sources: [],
      read: () => Promise.resolve({ kept: 40, limit: 40 }),
    },
    {
      id: "reflectionVoice",
      concern: "phone",
      words: words.reflectionVoice,
      unit: "bytes",
      sources: [],
      read: () => Promise.resolve({ kept: 950_000, limit: 1_000_000 }),
    },
  ]
  return {
    ...real,
    limits: real.createLimits(rows),
    rowsOf: (): ReadonlyArray<LimitRow> => rows,
  }
})

afterEach(cleanup)

it("shows each limit, where it stands, and what happens at it", async () => {
  render(<DeviceLimits concern="phone" />)
  expect(await screen.findByText("12 of 50 kept")).toBeTruthy()
  expect(screen.getByText(PHONE_LIMITS.wordSets.what)).toBeTruthy()
  expect(screen.getByText(PHONE_LIMITS.wordSets.then)).toBeTruthy()
  expect(screen.getAllByText(WHAT_HAPPENS["makes-room"])).toHaveLength(2)
  expect(screen.getAllByText(WHAT_HAPPENS.refused)).toHaveLength(1)
  expect(screen.getByText("Couldn't count this just now.")).toBeTruthy()
})

it("gives a limit that turns things away its key once it is reached (KEY1)", async () => {
  render(<DeviceLimits concern="phone" />)
  expect(await screen.findByText("40 of 40 kept")).toBeTruthy()
  // Under a host that opens no pages, the key says where the page is.
  expect(screen.getByText(elsewhere("sendHome"))).toBeTruthy()
  // A size refuses before it is reached: near it, its key shows.
  expect(screen.getByText(elsewhere("reflections"))).toBeTruthy()
  // Word sets at 12 of 50 carry the same key, which doesn't show below the
  // limit: only the grammar lens takes' does.
  expect(screen.getAllByText(elsewhere("sendHome"))).toHaveLength(1)
})

it("counts again on a pull while it shows, and says when one couldn't be counted (PULL4)", async () => {
  const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
  const { LIMITS_WORDS } = await import("@/lib/limits/words")
  const { unmount } = render(<DeviceLimits concern="phone" />)
  await expect(screenRefreshers.checkAll()).resolves.toEqual([
    LIMITS_WORDS.pull,
  ])
  unmount()
  await expect(screenRefreshers.checkAll()).resolves.toEqual([])
})
