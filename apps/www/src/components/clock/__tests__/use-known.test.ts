/**
 * @vitest-environment jsdom
 *
 * Every Clock screen reads what Clock knows through `useClockKnown`: opening
 * one asks home for the sittings it recorded, and what home gave joins the
 * practice Clock counts.
 */
import { act, cleanup, renderHook } from "@testing-library/react"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import type { LeftsAsk } from "@/lib/home-link/app-event-lefts"
import type { Asked } from "@/lib/home-link/while-busy"

const home: { asks: Array<LeftsAsk>; lefts: Array<unknown> } = vi.hoisted(
  () => ({ asks: [], lefts: [] })
)

vi.mock("@/lib/home-link/app-event-lefts", () => ({
  askLefts: (ask: LeftsAsk): Promise<Asked> => {
    home.asks.push(ask)
    return Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify({ lefts: home.lefts, partial: false }),
      },
    })
  },
}))

vi.mock("@/lib/home-link/game-schedule", () => ({
  askGameSchedule: (): Promise<Asked> =>
    Promise.resolve({ kind: "unreachable" }),
}))

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  home.asks = []
  const at = Date.now() - 60 * 60_000
  home.lefts = [
    {
      pipeline: "rust-rounds",
      affordance: "card",
      surface: "apk",
      at: new Date(at).toISOString(),
      startedAt: new Date(at - 20 * 60_000).toISOString(),
      place: "card",
    },
  ]
})
afterEach(cleanup)

describe("CLS3: a Clock screen counts the practice home recorded", () => {
  it("asks home as it opens, and folds the sittings into what Clock knows", async () => {
    const { useClockKnown } = await import("@/components/clock/use-known")
    const { result } = renderHook(() => useClockKnown())
    expect(result.current.known.happened.recorded).toEqual([])
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(home.asks.length).toBeGreaterThan(0)
    expect(result.current.known.happened.recorded).toEqual([
      expect.objectContaining({ practice: "rust-rounds", reached: "stayed" }),
    ])
  })
  it("asks home again when the phone's time zone changes", async () => {
    const zone = process.env.TZ
    onTestFinished(() => {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    })
    process.env.TZ = "America/New_York"
    const { useClockKnown } = await import("@/components/clock/use-known")
    const { rerender } = renderHook(() => useClockKnown())
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    const asked = home.asks.length
    // Same offset, another zone: the day stays, only the zone moves.
    process.env.TZ = "America/Toronto"
    rerender()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(home.asks.length).toBeGreaterThan(asked)
  })
})
