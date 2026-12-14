import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { headStart } from "@/lib/head-start"

describe("headStart", () => {
  it("reads a query into the cache", async () => {
    const queryClient = new QueryClient()
    await headStart(queryClient, {
      queryKey: ["kept"],
      queryFn: () => Promise.resolve(7),
    })
    expect(queryClient.getQueryData(["kept"])).toBe(7)
  })

  it("never rejects when the read fails", async () => {
    const queryClient = new QueryClient()
    await expect(
      headStart(queryClient, {
        queryKey: ["failing"],
        queryFn: () => Promise.reject(new Error("home is away")),
      })
    ).resolves.toBeUndefined()
  })

  it("skips a query still fresh", async () => {
    const queryClient = new QueryClient()
    const queryFn = vi.fn(() => Promise.resolve("once"))
    const options = { queryKey: ["fresh"], queryFn, staleTime: 60_000 }
    await headStart(queryClient, options)
    await headStart(queryClient, options)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })
})
