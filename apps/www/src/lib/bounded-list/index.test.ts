/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { boundedList } from "@/lib/bounded-list"

const isNumber = (value: unknown): value is number => typeof value === "number"
const list = boundedList("test:list", 3, isNumber)
const is =
  (n: number) =>
  (other: number): boolean =>
    other === n

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("boundedList", () => {
  it("keeps the newest first, replaces a match, and drops the oldest past the limit", () => {
    for (const n of [1, 2, 3, 2, 4]) list.put(n, is(n))

    expect(list.read()).toEqual([4, 2, 3])
    list.remove(is(2))
    expect(list.read()).toEqual([4, 3])
  })

  it("rewrites the others in the same write as a put", () => {
    list.put(1, is(1))
    list.put(2, is(2))
    const setItem = vi.spyOn(Storage.prototype, "setItem")
    list.put(5, is(5), (other) => other * 10)
    expect(setItem).toHaveBeenCalledOnce()
    expect(list.read()).toEqual([5, 20, 10])
  })

  it("says at-limit from the put that fills the list, before the oldest goes", () => {
    expect([1, 2].map((n) => list.put(n, is(n)))).toEqual(["kept", "kept"])
    expect(list.put(3, is(3))).toBe("at-limit")
    expect(list.read()).toEqual([3, 2, 1])
    expect(list.put(4, is(4))).toBe("at-limit")
    expect(list.read()).toEqual([4, 3, 2])
    list.remove(is(4))
    expect(list.put(3, is(3))).toBe("kept")
  })

  it("keeps an order it is given, and past the limit lets its last go, the one just put or not", () => {
    const ordered = boundedList(
      "test:ordered",
      3,
      (v): v is number => typeof v === "number",
      (a, b) => b - a
    )
    for (const n of [2, 9, 5, 7]) ordered.put(n, is(n))
    expect(ordered.read()).toEqual([9, 7, 5])
    ordered.put(1, is(1))
    expect(ordered.read()).toEqual([9, 7, 5])
  })

  it("says whether the device stored each write", () => {
    expect(list.put(1, is(1))).toBe("kept")
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    expect(list.put(2, is(2))).toBe("unwritable")
    expect(list.remove(is(1))).toBe(false)
    expect(list.read()).toEqual([1])
  })

  // Copying an unreadable list aside is KR1's (lib/__tests__/kept-records.test.ts).
  it("reads none of a list it cannot parse, and keeps the items it can", () => {
    localStorage.setItem("test:list", "{not json")
    expect(list.read()).toEqual([])
    localStorage.setItem("test:list", JSON.stringify([1, "two", 3]))
    expect(list.read()).toEqual([1, 3])
  })
})
