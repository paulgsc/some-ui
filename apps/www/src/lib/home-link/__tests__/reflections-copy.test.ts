/**
 * The written reflections two phones on one home read (RHW1, HOME-STATE HS5,
 * #4050): each phone its own list, copy and pairing, against one home, in
 * every order of a send, a let go and a read.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { Held } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { reflectionsCopy } from "@/lib/home-link/reflections-copy"
import type { Asked } from "@/lib/home-link/while-busy"
import type { Reflection } from "@/lib/session-reflection"
import { besideKept } from "@/lib/session-reflection/at-home"

const line = (id: string, day = 1): Reflection => ({
  id,
  sessionId: "session-1",
  createdAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  atMs: null,
  body: { kind: "text", text: `line ${id}` },
})

type Home = {
  held: Array<Held>
  /** What it answers in place of its reflections: a status, or nothing. */
  odd: number | "away" | null
}

const homeOf = (...held: ReadonlyArray<Held>): Home => ({
  held: [...held],
  odd: null,
})

function phoneOn(home: Home): {
  kept: Array<Reflection>
  letGo: (id: string) => void
  send: () => void
  read: () => ReadonlyArray<string>
  refresh: () => Promise<void>
  pair: (pairing: Pairing) => void
  asks: () => number
} {
  const kept: Array<Reflection> = []
  const gone = new Set<string>()
  const watching = new Set<() => void>()
  let pairing: Pairing = { kind: "paired", id: "p1" }
  let asks = 0
  const copy = reflectionsCopy({
    key: "copy",
    storage: () => storage,
    inFront: () => true,
    pairing: () => pairing,
    watchPairing: (listener) => {
      watching.add(listener)
      return (): void => void watching.delete(listener)
    },
    own: () => new Set(kept.map((r) => r.id)),
    takes: ({ id }) => !gone.has(id),
    ask: (): Promise<Asked> => {
      asks += 1
      if (home.odd === "away") return Promise.resolve({ kind: "unreachable" })
      return Promise.resolve({
        kind: "answered",
        answer: {
          status: home.odd ?? 200,
          body: JSON.stringify({ reflections: home.held }),
        },
      })
    },
  })
  const storage = inMemoryStorage()
  return {
    kept,
    letGo: (id): void => {
      gone.add(id)
      const at = kept.findIndex((r) => r.id === id)
      if (at !== -1) kept.splice(at, 1)
    },
    send: (): void => {
      const ids = new Set(home.held.map((r) => r.id))
      home.held.push(...kept.filter((r) => !ids.has(r.id)))
    },
    read: () =>
      [...kept, ...besideKept(copy.held(), kept, gone)].map((r) => r.id),
    refresh: copy.refresh,
    pair: (next): void => {
      pairing = next
      for (const listener of watching) listener()
    },
    asks: () => asks,
  }
}

describe("RHW1: a reflection typed on one phone is read on the other", () => {
  it("reads it once it is sent and this phone asked, and shows its own once", async () => {
    const home = homeOf()
    const [one, two] = [phoneOn(home), phoneOn(home)]
    one.kept.push(line("a"))
    await two.refresh()
    expect(two.read()).toEqual([])
    one.send()
    await two.refresh()
    expect(two.read()).toEqual(["a"])
    two.kept.push(line("b"))
    two.send()
    await two.refresh()
    await one.refresh()
    expect(two.read()).toEqual(["b", "a"])
    expect(one.read()).toEqual(["a", "b"])
    // Nothing home gave is this phone's own, so none of it goes back.
    expect(two.kept.map((r) => r.id)).toEqual(["b"])
    expect(home.held).toHaveLength(2)
  })

  it.each(["before the read", "after it"])(
    "keeps one let go here gone, let go %s, and the other phone still reads it",
    async (when) => {
      const home = homeOf(line("a"), line("b"))
      const [one, two] = [phoneOn(home), phoneOn(home)]
      if (when === "before the read") two.letGo("a")
      await two.refresh()
      if (when === "after it") two.letGo("a")
      expect(two.read()).toEqual(["b"])
      await two.refresh()
      expect(two.read()).toEqual(["b"])
      await one.refresh()
      expect(one.read()).toEqual(["a", "b"])
      expect(home.held).toHaveLength(2)
    }
  )

  it("reads one that left this phone's offline set back from home", async () => {
    const home = homeOf()
    const phone = phoneOn(home)
    phone.kept.push(line("a"), line("b"))
    phone.send()
    await phone.refresh()
    phone.kept.shift()
    await phone.refresh()
    expect(phone.read()).toEqual(["b", "a"])
  })

  it.each([404, 401, 403, 500, "away"] as const)(
    "shows what it last read when home answers %s",
    async (odd) => {
      const home = homeOf(line("a"))
      const phone = phoneOn(home)
      await phone.refresh()
      home.odd = odd
      await phone.refresh()
      expect(phone.read()).toEqual(["a"])
    }
  )

  it("shows nothing of a home it is no longer paired with", async () => {
    const home = homeOf(line("a"))
    const phone = phoneOn(home)
    await phone.refresh()
    phone.pair({ kind: "unpaired" })
    expect(phone.read()).toEqual([])
    await phone.refresh()
    expect(phone.asks()).toBe(1)
    home.held = [line("c")]
    phone.pair({ kind: "paired", id: "p2" })
    expect(phone.read()).toEqual([])
    await phone.refresh()
    expect(phone.read()).toEqual(["c"])
  })

  it("asks once the pairing is known, when asked as the app starts", async () => {
    const phone = phoneOn(homeOf(line("a")))
    phone.pair({ kind: "reading" })
    const reading = phone.refresh()
    expect(phone.asks()).toBe(0)
    phone.pair({ kind: "paired", id: "p1" })
    await reading
    expect(phone.read()).toEqual(["a"])
  })

  it("leaves out what this build can't read, and anything but a typed line", async () => {
    const phone = phoneOn(
      homeOf(
        line("a"),
        { id: "odd" },
        {
          ...line("v"),
          body: { kind: "answers", answers: { difficulty: "right" } },
        }
      )
    )
    await phone.refresh()
    expect(phone.read()).toEqual(["a"])
  })
})
