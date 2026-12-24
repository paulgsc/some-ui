/** One part of a phone's report that hangs or fails is a part not known (#4345). */
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { orNull, PART_MS } from "@/lib/phone-running/bounded"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it("gives what was found, or null for a read that fails or never ends", async () => {
  expect(await orNull(() => 0)).toBe(0)
  expect(await orNull(() => Promise.reject(new Error("no")))).toBeNull()
  expect(
    await orNull((): number => {
      throw new Error("no")
    })
  ).toBeNull()
  const hung = orNull(() => new Promise<number>(() => undefined))
  await vi.advanceTimersByTimeAsync(PART_MS)
  expect(await hung).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})
