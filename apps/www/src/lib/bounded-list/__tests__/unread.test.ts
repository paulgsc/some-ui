/**
 * @vitest-environment jsdom
 *
 * UR1 (#4421): a row a build couldn't read comes back once one can, and one
 * let go since stays gone. The newer build reads rows of either shape, the
 * older only its own; `plain` is an older build from before UR1, which notes
 * nothing of what it couldn't read.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { UnreadRows } from "@/lib/bounded-list"
import { appendList, boundedList } from "@/lib/bounded-list"

const KEY = "some-ui:words"
type Row = { readonly id: string; readonly at: number; readonly shape?: "new" }

const isAny = (value: unknown): value is Row =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  ["undefined", "new"].includes(String(Reflect.get(value, "shape")))
const isOld = (value: unknown): value is Row =>
  isAny(value) && value.shape === undefined

const ROWS: UnreadRows<Row> = {
  id: ({ id }) => id,
  at: ({ at }) => at,
  fromCopy: () => false,
}
type List = ReturnType<typeof boundedList<Row>>
const newer = (more: Partial<UnreadRows<Row>> = {}, limit = 10): List =>
  boundedList(KEY, limit, isAny, undefined, { ...ROWS, ...more })
const older = (limit = 10): List =>
  boundedList(KEY, limit, isOld, undefined, ROWS)
const plain = (): List => boundedList(KEY, 10, isOld)

const row = (id: string, at: number): Row => ({ id, at })
const made = (id: string, at: number): Row => ({ id, at, shape: "new" })
const ids = (list: Pick<List, "read">): ReadonlyArray<string> =>
  list.read().map(({ id }) => id)
const same =
  (id: string) =>
  (other: Row): boolean =>
    other.id === id

/** Refuses each write under `prefix`, or of any key, until the stop. */
function full(prefix = ""): () => void {
  const set = Storage.prototype.setItem
  const spy = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(prefix))
        throw new DOMException("full", "QuotaExceededError")
      set.call(this, key, value)
    })
  return () => spy.mockRestore()
}

beforeEach(() => {
  localStorage.clear()
  newer().replace([row("c", 3), made("b", 2), row("a", 1)])
})

describe("a row an older build couldn't read (UR1)", () => {
  it("comes back in its place once a build reads it, though the older one wrote, twice opened", () => {
    expect(ids(older())).toEqual(["c", "a"])
    older().put(row("d", 4), () => false)
    older().put(row("e", 5), () => false)
    expect(ids(older())).toEqual(["e", "d", "c", "a"])
    expect(ids(newer())).toEqual(["e", "d", "c", "b", "a"])
    // Stored so, and once: it is the list's from here.
    expect(ids(newer())).toEqual(["e", "d", "c", "b", "a"])
    newer().remove(same("b"))
    expect(ids(newer())).toEqual(["e", "d", "c", "a"])
  })

  it("comes back though a build between couldn't read it either", () => {
    older().remove(same("c"))
    boundedList(KEY, 10, isOld, undefined, ROWS).put(row("f", 6), () => false)
    expect(ids(newer())).toEqual(["f", "b", "a"])
  })

  it("never brings back what the older build read and let go", () => {
    older().remove(same("a"))
    expect(ids(newer())).toEqual(["c", "b"])
    expect(ids(newer())).toEqual(["c", "b"])
  })

  it("goes again to an older build, and comes back again, let go in between or not", () => {
    older().put(row("d", 4), () => false)
    expect(ids(newer())).toEqual(["d", "c", "b", "a"])
    older().put(row("e", 5), () => false)
    expect(ids(newer())).toEqual(["e", "d", "c", "b", "a"])
    newer().remove(same("b"))
    older().put(row("f", 6), () => false)
    expect(ids(newer())).toEqual(["f", "e", "d", "c", "a"])
  })

  it("gives way to one said again under its id, and stays gone where the store says so", () => {
    older().put(row("b", 9), () => false)
    expect(newer().read()).toEqual([row("b", 9), row("c", 3), row("a", 1)])
    localStorage.clear()
    newer().replace([made("b", 2)])
    older().put(row("a", 1), () => false)
    expect(ids(newer({ gone: ({ id }) => id === "b" }))).toEqual(["a"])
  })

  it("is found though the older build only read the list, and one damaged keeps none of the others", () => {
    localStorage.setItem(KEY, JSON.stringify([made("b", 2), { id: 7 }, "?"]))
    older().read()
    older().put(row("a", 1), () => false)
    expect(ids(newer())).toEqual(["b", "a"])
    newer().put(row("d", 4), () => false)
    expect(ids(newer())).toEqual(["d", "b", "a"])
  })
})

describe("of a copy an earlier build made, which noted nothing (UR1)", () => {
  it("brings back what still can't be read once it can, and a row that reads now only as `fromCopy` says", () => {
    plain().put(row("d", 4), () => false)
    plain().remove(same("a"))
    expect(ids(newer())).toEqual(["d", "c"])

    localStorage.clear()
    newer().replace([made("b", 2), row("a", 1)])
    plain().remove(same("a"))
    expect(ids(newer({ fromCopy: ({ id }) => id === "b" }))).toEqual(["b"])

    // First looked through by a build that can't read it either.
    localStorage.clear()
    newer().replace([made("b", 2), row("a", 1)])
    plain().remove(same("a"))
    older().read()
    expect(ids(newer())).toEqual(["b"])
  })

  it("passes over a copy that is no list", () => {
    localStorage.setItem(KEY, "{")
    plain().put(row("a", 1), () => false)
    expect(ids(newer({ fromCopy: () => true }))).toEqual(["a"])
  })
})

describe("at the list's limit and on a full phone (UR1)", () => {
  it("waits, noted, until there is a place, and takes that of the oldest which may leave", () => {
    older(2).put(row("d", 4), () => false)
    expect(ids(older(2))).toEqual(["d", "c"])
    expect(ids(newer({}, 2))).toEqual(["d", "c"])
    expect(ids(newer({ mayLeave: ({ id }) => id === "c" }, 2))).toEqual([
      "d",
      "b",
    ])
  })

  it("is shown though it can't be stored, goes in with the next write, and is let go of from there", () => {
    older().put(row("d", 4), () => false)
    const room = full()
    expect(ids(newer())).toEqual(["d", "c", "b", "a"])
    expect(newer().remove(same("b"))).toBe(false)
    room()
    const spy = full(`${KEY}:unread`)
    expect(newer().remove(same("c"))).toBe(true)
    spy()
    expect(ids(newer())).toEqual(["d", "b", "a"])
  })

  it("let go of while it was only shown, stays gone", () => {
    older().put(row("d", 4), () => false)
    const room = full()
    const list = newer()
    expect(ids(list)).toContain("b")
    room()
    expect(list.remove(same("b"))).toBe(true)
    expect(ids(newer())).toEqual(["d", "c", "a"])
  })

  it("isn't lost where a full phone couldn't note it: its copy is looked through again", () => {
    const room = full(`${KEY}:unread`)
    // The copy under `:unreadable:` is refused too, so nothing is written over.
    expect(older().put(row("d", 4), () => false)).toBe("unwritable")
    room()
    expect(older().put(row("d", 4), () => false)).toBe("kept")
    expect(ids(newer())).toEqual(["d", "c", "b", "a"])
  })
})

describe("a list that only grows (UR1)", () => {
  type Grows = ReturnType<typeof appendList<Row>>
  const list = (guard: typeof isAny, max = 10): Grows =>
    appendList(KEY, max, guard, { ...ROWS, fromCopy: () => true })

  beforeEach(() => {
    localStorage.clear()
    for (const each of [row("a", 1), made("b", 2), row("c", 3)])
      list(isAny).append(each)
  })

  it("takes a row back in its place, oldest first, with the next one after it", () => {
    list(isOld).append(row("d", 4))
    expect(ids(list(isOld))).toEqual(["a", "c", "d"])
    expect(ids(list(isAny))).toEqual(["a", "b", "c", "d"])
    list(isAny).append(row("e", 5))
    expect(ids(list(isAny))).toEqual(["a", "b", "c", "d", "e"])
  })

  it("keeps one waiting while it is full", () => {
    list(isOld).append(row("d", 4))
    expect(ids(list(isAny, 3))).toEqual(["a", "c", "d"])
    expect(ids(list(isAny, 4))).toEqual(["a", "b", "c", "d"])
  })
})
