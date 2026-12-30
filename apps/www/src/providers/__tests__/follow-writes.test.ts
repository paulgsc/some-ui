/**
 * HERD5's marks (`lib/pull-refresh/written`) start as the app's one query
 * cache is made, so before any write the phone can make; and in the phone's
 * build alone.
 */
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("the app's query cache and the phone's writes (HERD5)", () => {
  it.each([
    ["the phone's build", "true", true],
    ["a web build", "", false],
  ] as const)(
    "in %s, what it held before the first write is told from what came after",
    async (_build, flag, marks) => {
      vi.stubEnv("VITE_DEVICE_BACKEND", flag)
      const { queryClient } = await import("@/providers/tanstack-query")
      const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
      const { writtenSince } = await import("@/lib/pull-refresh/written")
      const queryKey = ["read before"]
      queryClient.setQueryData(queryKey, "a")
      const query = queryClient.getQueryCache().find({ queryKey })
      if (query === undefined) throw new Error("not in the cache")
      expect(writtenSince(query)).toBe(false)
      screenRefreshers.changed()
      expect(writtenSince(query)).toBe(marks)
      queryClient.setQueryData(queryKey, "b")
      expect(writtenSince(query)).toBe(false)
    }
  )
})
