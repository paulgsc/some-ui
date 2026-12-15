import { describe, expect, it } from "vitest"

import {
  CONTENT_CACHES,
  contentRoomFor,
  makesRoomFor,
} from "@core-utils/lib/content-cache"

type Item = { readonly id: string; readonly at: number }
const items = (n: number): Array<Item> =>
  Array.from({ length: n }, (_, at) => ({ id: `i${at}`, at }))
const at = (item: Item): number => item.at
const ids = (room: ReadonlyArray<Item> | null): Array<string> | null =>
  room === null ? null : room.map((item) => item.id)

describe("makesRoomFor: at a cap, only what home holds leaves", () => {
  it("lets nothing go while there is room", () => {
    expect(makesRoomFor(items(3), 5, 2, () => true, at)).toEqual([])
  })

  it("lets the oldest go, as many as come in past the cap", () => {
    expect(ids(makesRoomFor(items(5), 5, 2, () => true, at))).toEqual([
      "i0",
      "i1",
    ])
  })

  it("passes over what home lacks, whatever its age", () => {
    const held = (item: Item): boolean => item.id !== "i0"
    expect(ids(makesRoomFor(items(5), 5, 1, held, at))).toEqual(["i1"])
  })

  it("lets nothing go when home holds too few to make the room", () => {
    const held = (item: Item): boolean => item.id === "i4"
    expect(makesRoomFor(items(5), 5, 2, held, at)).toBeNull()
    expect(makesRoomFor(items(5), 5, 1, () => false, at)).toBeNull()
  })

  it("orders by age, not by place in the list", () => {
    const shuffled = [...items(4)].reverse()
    expect(ids(makesRoomFor(shuffled, 4, 1, () => true, at))).toEqual(["i0"])
  })
})

describe("contentRoomFor: each content kind under its own cap", () => {
  it("reads the cap of its kind", () => {
    const cap = CONTENT_CACHES.wordSets.cap
    expect(
      contentRoomFor("wordSets", items(cap - 1), 1, () => true, at)
    ).toEqual([])
    expect(
      ids(contentRoomFor("wordSets", items(cap), 1, () => true, at))
    ).toEqual(["i0"])
  })
})
