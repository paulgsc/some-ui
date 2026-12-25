/**
 * A kind home lists, then gives one by one (HOME-STATE HS4, #4050): only
 * what this phone lacks is asked for, a session that grew is read again, and
 * one home can't give never holds back the rest, and one read asks for only
 * so many.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Listed } from "@/lib/home-link/listed-copy"
import { A_READ, listedCopy } from "@/lib/home-link/listed-copy"
import type { Asked } from "@/lib/home-link/while-busy"

const answered = (body: unknown, status = 200): Promise<Asked> =>
  Promise.resolve({
    kind: "answered",
    answer: { status, body: JSON.stringify(body) },
  })

const One = z.object({ id: z.string(), items: z.array(z.string()) })

function world(over: { maxBytes?: number } = {}): {
  home: Map<string, Array<string>>
  own: Set<string>
  asked: Array<string>
  /** Answers that aren't home's session: a status, or home away. */
  odd: Map<string, number | "away">
  storage: Storage
  open: () => HomeCopy
} {
  const home = new Map<string, Array<string>>()
  const own = new Set<string>()
  const asked: Array<string> = []
  const odd = new Map<string, number | "away">()
  const storage = inMemoryStorage()
  const answer = (name: string, body: unknown): Promise<Asked> => {
    asked.push(name)
    const how = odd.get(name)
    if (how === "away") return Promise.resolve({ kind: "unreachable" })
    return how === undefined ? answered(body) : answered({}, how)
  }
  return {
    home,
    own,
    asked,
    odd,
    storage,
    open: () =>
      listedCopy({
        key: "copy",
        storage: () => storage,
        inFront: () => true,
        pairing: () => ({ kind: "paired", id: "p1" }),
        watchPairing: () => (): void => undefined,
        own: () => own,
        askList: () =>
          answer(
            "list",
            [...home].map(([id, items]): Listed => ({
              id,
              mark: String(items.length),
              at: id,
            }))
          ),
        list: z.array(
          z.object({ id: z.string(), mark: z.string(), at: z.string() })
        ),
        askOne: (id) => answer(id, { id, items: home.get(id) }),
        one: One,
        order: (held) => held.id.charCodeAt(0),
        maxBytes: over.maxBytes ?? 10_000,
      }),
  }
}

const shown = (copy: HomeCopy): ReadonlyArray<unknown> =>
  copy.held().map((each) => [each.id, One.parse(each).items.length])

describe("listedCopy", () => {
  it("asks for each session this phone lacks, newest first, once", async () => {
    const w = world()
    w.home.set("a", ["1"]).set("b", ["1", "2"]).set("mine", ["1"])
    w.own.add("mine")
    const copy = w.open()
    await copy.refresh()
    expect(w.asked).toEqual(["list", "b", "a"])
    expect(shown(copy)).toEqual([
      ["b", 2],
      ["a", 1],
    ])
    await w.open().refresh()
    expect(w.asked).toEqual(["list", "b", "a", "list"])
  })

  it("reads a session again once it has grown, and shows it once", async () => {
    const w = world()
    w.home.set("a", ["1"]).set("b", ["1"])
    const copy = w.open()
    await copy.refresh()
    w.home.set("a", ["1", "2", "3"])
    await copy.refresh()
    expect(w.asked.slice(3)).toEqual(["list", "a"])
    expect(shown(copy)).toEqual([
      ["b", 1],
      ["a", 3],
    ])
  })

  it.each([500, 404])(
    "passes over a session home answers %i for, and asks for it again",
    async (status) => {
      const w = world()
      w.home.set("a", ["1"]).set("b", ["1"]).set("c", ["1"])
      w.odd.set("b", status)
      const copy = w.open()
      await copy.refresh()
      expect(shown(copy)).toEqual([
        ["c", 1],
        ["a", 1],
      ])
      w.odd.clear()
      await copy.refresh()
      expect(w.asked.slice(4)).toEqual(["list", "b"])
    }
  )

  it("passes over many home can't give at once, and ends the read when home is away", async () => {
    const w = world()
    w.home.set("a", ["1"]).set("b", ["1"]).set("c", ["1"])
    w.odd.set("c", 500).set("b", 500)
    const copy = w.open()
    await copy.refresh()
    expect(shown(copy)).toEqual([["a", 1]])
    w.odd.set("c", "away")
    await copy.refresh()
    expect(w.asked.slice(4)).toEqual(["list", "c"])
  })

  it("asks for at most A_READ sessions a read, the newest, and the rest with the next", async () => {
    const w = world()
    const names = Array.from({ length: A_READ + 3 }, (_, n) =>
      String.fromCharCode(97 + n)
    )
    for (const name of names) w.home.set(name, ["1"])
    const copy = w.open()
    await copy.refresh()
    expect(w.asked.slice(1)).toEqual([...names].reverse().slice(0, A_READ))
    await copy.refresh()
    expect(copy.held()).toHaveLength(names.length)
  })

  it("reads the older ones though the newest A_READ can't be given", async () => {
    const w = world()
    const names = Array.from({ length: A_READ + 3 }, (_, n) =>
      String.fromCharCode(97 + n)
    )
    for (const name of names) w.home.set(name, ["1"])
    for (const name of names.slice(3)) w.odd.set(name, 500)
    const copy = w.open()
    await copy.refresh()
    expect(copy.held()).toEqual([])
    await copy.refresh()
    expect(shown(copy)).toEqual([
      ["c", 1],
      ["b", 1],
      ["a", 1],
    ])
  })

  it("ends the read when home is busy, and starts the next with that one", async () => {
    const w = world()
    w.home.set("a", ["1"]).set("b", ["1"]).set("c", ["1"])
    w.odd.set("b", 429)
    const copy = w.open()
    await copy.refresh()
    expect(w.asked).toEqual(["list", "c", "b"])
    w.odd.clear()
    await copy.refresh()
    expect(w.asked.slice(3)).toEqual(["list", "b", "a"])
  })

  it("asks first for a new session that failed once, though the copy is full", async () => {
    const w = world({ maxBytes: 60 })
    for (const name of ["a", "b", "c", "d", "e"]) w.home.set(name, ["1"])
    const copy = w.open()
    await copy.refresh()
    w.home.set("z", ["1"])
    w.odd.set("z", 500)
    await copy.refresh()
    w.odd.clear()
    await copy.refresh()
    expect(copy.held().map(({ id }) => id)).toContain("z")
  })

  it("ends the read at the first it has no room for, and never asks for that one again", async () => {
    const w = world({ maxBytes: 60 })
    for (const name of ["a", "b", "c", "d", "e"]) w.home.set(name, ["1"])
    const copy = w.open()
    await copy.refresh()
    expect(w.asked).toEqual(["list", "e", "d", "c"])
    expect(shown(copy)).toEqual([
      ["e", 1],
      ["d", 1],
    ])
    await copy.refresh()
    expect(w.asked.slice(4)).toEqual(["list", "b"])
  })
})

it("tells a list only under the pairing it was asked under", async () => {
  for (const after of ["p1", "p2"]) {
    let id = "p1"
    const told: Array<[ReadonlyArray<string>, string]> = []
    const copy = listedCopy({
      key: "copy",
      storage: () => inMemoryStorage(),
      inFront: () => true,
      pairing: () => ({ kind: "paired", id }),
      watchPairing: () => (): void => undefined,
      own: () => new Set(["a"]),
      askList: () => {
        // Paired anew as home answers.
        id = after
        return answered([{ id: "a", mark: "1", at: "a" }])
      },
      list: z.array(
        z.object({ id: z.string(), mark: z.string(), at: z.string() })
      ),
      listed: (all, under) => told.push([all.map((each) => each.id), under]),
      askOne: () => answered({}, 404),
      one: One,
      order: () => 0,
      maxBytes: 10_000,
    })
    await copy.refresh()
    expect(told).toEqual(after === "p1" ? [[["a"], "p1"]] : [])
  }
})
