/**
 * How My data's pages ask home on the phone (LA8): the record's count goes
 * with the overview's read alone, never with a list's, every kind's included.
 */
import { afterEach, expect, it, vi } from "vitest"

import type { KeptAsked } from "@/lib/home-link/kept-read"

const askKept = vi.hoisted(() =>
  vi.fn((..._asked: ReadonlyArray<unknown>): Promise<KeptAsked> =>
    Promise.resolve({ kind: "unpaired" })
  )
)
vi.mock("@/lib/home-link/kept-read", () => ({ askKept }))

const { phoneMyData } = await import("@/lib/my-data")

afterEach(() => {
  askKept.mockClear()
})

it("asks for the record's count on the overview alone (LA8)", async () => {
  const data = phoneMyData()
  data.open({ at: "overview" })
  await vi.waitFor(() => expect(askKept).toHaveBeenCalledTimes(1))
  expect(askKept).toHaveBeenLastCalledWith(null, null, true)
  data.open({ at: "recordings", of: null, phoneOnly: false })
  await vi.waitFor(() => expect(askKept).toHaveBeenCalledTimes(2))
  expect(askKept).toHaveBeenLastCalledWith(null, null, false)
  data.open({ at: "recordings", of: "lens", phoneOnly: false })
  await vi.waitFor(() => expect(askKept).toHaveBeenCalledTimes(3))
  expect(askKept).toHaveBeenLastCalledWith("lens", null, false)
})
