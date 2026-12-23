/**
 * A kind home lists, then gives one by one (HOME-STATE HS4, #4050): only
 * what this phone lacks is asked for, a session that grew is read again, and
 * one home can't give never holds back the rest.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Listed } from "@/lib/home-link/listed-copy"
import { listedCopy } from "@/lib/home-link/listed-copy"
import type { Pairing } from "@/lib/home-link/model"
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
  paired: { now: Pairing }
  storage: Storage
  open: () => HomeCopy
} {
  const home = new Map<string, Array<string>>()
  const own = new Set<string>()
  const asked: Array<string> = []
  const odd = new Map<string, number | "away">()
  const paired: { now: Pairing } = { now: { kind: "paired", id: "p1" } }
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
    paired,
    storage,
    open: () =>
      listedCopy({
        key: "copy",
        storage: () => storage,
        inFront: () => true,
        pairing: () => paired.now,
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
        size: (held) => One.parse(held).items.length,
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

  it("ends the read at two in a row home can't give, and when home is away", async () => {
    const w = world()
    w.home.set("a", ["1"]).set("b", ["1"]).set("c", ["1"])
    w.odd.set("c", 500).set("b", 500)
    await w.open().refresh()
    expect(w.asked).toEqual(["list", "c", "b"])
    w.odd.set("c", "away")
    await w.open().refresh()
    expect(w.asked.slice(3)).toEqual(["list", "c"])
  })

  it("keeps what it holds when home's list doesn't come", async () => {
    const w = world()
    w.home.set("a", ["1"])
    await w.open().refresh()
    w.odd.set("list", "away")
    const copy = w.open()
    await copy.refresh()
    expect(shown(copy)).toEqual([["a", 1]])
  })

  it("lets go of the oldest past its bytes, and doesn't ask for them again", async () => {
    const w = world({ maxBytes: 60 })
    w.home.set("a", ["1"]).set("b", ["1"]).set("c", ["1"])
    const copy = w.open()
    await copy.refresh()
    expect(shown(copy)).toEqual([
      ["c", 1],
      ["b", 1],
    ])
    await copy.refresh()
    expect(w.asked.slice(4)).toEqual(["list"])
  })

  it("starts over under another pairing, showing nothing of the old home's", async () => {
    const w = world()
    w.home.set("a", ["1"])
    const copy = w.open()
    await copy.refresh()
    w.paired.now = { kind: "paired", id: "p2" }
    expect(copy.held()).toEqual([])
    w.home.clear()
    w.home.set("z", ["1"])
    await copy.refresh()
    expect(shown(copy)).toEqual([["z", 1]])
  })
})
