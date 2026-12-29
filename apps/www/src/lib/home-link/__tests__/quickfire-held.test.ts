/**
 * @vitest-environment jsdom
 *
 * What Settings hears of Quickfire's picks at home (QF2, #4471): that some are
 * there, though the phone isn't paired now, from the copy it read while it was.
 */
import { renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { COPIES } from "@/lib/home-link/copy-keys"
import { quickfireLane } from "@/lib/home-link/quickfire"

vi.mock("@/lib/home-link/index", async (original): Promise<object> => ({
  ...(await original<object>()),
  pairing: (): unknown => ({ kind: "unpaired" }),
  usePairing: (): unknown => ({ kind: "unpaired" }),
}))

it.each([0, 2])("hears of %i while unpaired", (n) => {
  const held = Array.from({ length: n }, (_, i) => ({ id: String(i) }))
  localStorage.setItem(COPIES.quickfirePicks.key, JSON.stringify({ held }))
  const { result } = renderHook(() => quickfireLane.useCounts())
  expect(result.current.held).toEqual({ quickfirePicks: n })
})
