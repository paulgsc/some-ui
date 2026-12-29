/**
 * @vitest-environment jsdom
 *
 * A screen with no Quickfire cards (C3075, #4471): it asks home as it opens
 * and as its last set closes, and says how the last ask ended.
 */
import { renderHook } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"

import { heard, withPairing } from "@/test-support/pairing"
import type { KeptRun } from "@/lib/home-link/kept-model"
import type * as Lanes from "@/lib/home-link/lanes"
import { nudgeLane } from "@/lib/home-link/lanes"
import { quickfireLane, useNoCards } from "@/lib/home-link/quickfire"

let last: KeptRun | null = null
vi.mock("@/lib/home-link", async (original) =>
  withPairing(await original<Parameters<typeof withPairing>[0]>())
)
vi.mock("@/lib/home-link/lanes", async (original): Promise<object> => ({
  ...(await original<typeof Lanes>()),
  nudgeLane: vi.fn(),
  useLaneRun: (): object => ({ last }),
}))

beforeEach(() => {
  last = null
  heard.pairing = { kind: "paired", id: "p" }
  vi.mocked(nudgeLane).mockClear()
})

/** 2:36 PM Pacific. */
const AT = Date.parse("2026-12-29T22:36:00Z")

it("asks home as it opens with none, and once its last set closes, and not between", () => {
  const { rerender, result } = renderHook(
    ({ isEmpty }) => useNoCards(isEmpty),
    { initialProps: { isEmpty: true } }
  )
  expect(vi.mocked(nudgeLane).mock.calls).toEqual([[quickfireLane]])
  rerender({ isEmpty: false })
  expect(result.current).toBeNull()
  expect(nudgeLane).toHaveBeenCalledTimes(1)
  rerender({ isEmpty: true })
  expect(nudgeLane).toHaveBeenCalledTimes(2)
})

it.each([
  [null, "They come from home."],
  [{ kind: "stopped" }, "They come from home."],
  [{ kind: "busy" }, "They come from home."],
  [{ kind: "synced", at: AT }, "None came from home at 2:36 PM."],
  [{ kind: "unreachable", at: AT }, "It couldn't reach home at 2:36 PM."],
  [
    { kind: "forgotten" },
    "Home no longer knows this phone. Pair it again in Settings.",
  ],
  [
    { kind: "failed", why: "fault" },
    "It couldn't get them from home just now.",
  ],
] satisfies ReadonlyArray<[KeptRun | null, string]>)(
  "after an ask that ended %o, says %s",
  (run, why) => {
    last = run
    const { result } = renderHook(() => useNoCards(true))
    expect(result.current).toBe(
      `This week's cards aren't on this phone yet. ${why}`
    )
  }
)
