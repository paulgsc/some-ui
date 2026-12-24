/**
 * KPT1 (HOME-STATE HS3, #4050): read aloud's paces and sentence tally on two
 * phones and one home, over the orders in which each reads home, sends,
 * counts and clears.
 */
import { canonicalJson } from "@some-ui/core-utils"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import {
  JOINED_KINDS,
  joinFromHome,
} from "@topik/lib/topik/adapter/read-aloud-home"
import type { KoreanEntry } from "@topik/lib/topik/adapter/read-aloud-store"
import {
  createReadAloudStore,
  READ_ALOUD_STORAGE_KEYS,
  readAloudForHome,
} from "@topik/lib/topik/adapter/read-aloud-store"
import { noteRead, noteShown } from "@topik/lib/topik/read-aloud/tally"
import { describe, expect, it } from "vitest"

type Home = Map<string, KoreanEntry>
let clock = Date.parse("2026-12-23T18:00:00Z")
const tick = (): string => new Date((clock += 60_000)).toISOString()

/** Both kinds, as `home` keeps them, with their own order left out. */
const onHome = (home: Home): string =>
  canonicalJson(
    Object.fromEntries([...home].map(([key, { body }]) => [key, body]))
  )

type Phone = {
  storage: ReturnType<typeof memoryStorage>
  store: ReturnType<typeof createReadAloudStore>
  shows: (key: string, isRead?: boolean) => void
  runs: (word: string, factor?: number) => void
  clears: () => void
  /** Reads home's and joins them. */
  reads: () => void
  /** Sends what it hasn't. */
  sends: () => void
  sees: () => string
}

const phone = (home: Home): Phone => {
  const storage = memoryStorage()
  const store = createReadAloudStore(storage)
  /** What it sent, as the drain remembers it. */
  let sent = new Map<string, string>()
  /** Of the kinds it had no room to join, what it sends in place of its own. */
  const unkept = new Map<string, ReadonlyArray<KoreanEntry>>()
  const nameOf = ({ kind, key }: KoreanEntry): string => `${kind}/${key}`
  return {
    storage,
    store,
    shows: (key: string, isRead = false): void => {
      const shown = noteShown(store.tally(), key, tick())
      store.saveTally(isRead ? noteRead(shown, key) : shown)
    },
    runs: (word: string, factor = 1): void => {
      const { seen, ...pace } = store.paces()[word] ?? { seen: 0 }
      store.savePace(word, { ...pace, factor, seen: seen + 1 })
    },
    clears: (): void => void store.clearTally(tick()),
    reads: (): void => {
      for (const kind of JOINED_KINDS) {
        const bodies = [...home.values()]
          .filter((entry) => entry.kind === kind)
          .map(({ body }): unknown => JSON.parse(JSON.stringify(body)))
        const joined = joinFromHome(kind, bodies, storage)
        if (joined.isKept) unkept.delete(kind)
        else unkept.set(kind, joined.lacking)
        const { held, lacking } = joined
        for (const entry of held)
          sent.set(nameOf(entry), canonicalJson(entry.body))
        for (const entry of lacking) sent.delete(nameOf(entry))
      }
    },
    sends: (): void => {
      const entries = readAloudForHome(storage).filter(
        ({ kind }) => (kind === "pace" || kind === "tally") && !unkept.has(kind)
      )
      for (const lacking of unkept.values())
        for (const entry of lacking) home.set(nameOf(entry), entry)
      const next = new Map<string, string>()
      for (const entry of entries) {
        const body = canonicalJson(entry.body)
        if (sent.get(nameOf(entry)) !== body) home.set(nameOf(entry), entry)
        next.set(nameOf(entry), body)
      }
      sent = next
    },
    sees: (): string => canonicalJson([store.tally(), store.paces()]),
  }
}

/** Each reads and sends, twice: all each has done has reached the other. */
const meet = (...phones: ReadonlyArray<Phone>): void => {
  for (let i = 0; i < 2; i += 1)
    for (const p of phones) {
      p.reads()
      p.sends()
    }
  for (const p of phones) p.reads()
}

/** Every way of taking `n` steps from `steps`. */
const walks = <T>(steps: ReadonlyArray<T>, n: number): Array<Array<T>> =>
  n === 0
    ? [[]]
    : walks(steps, n - 1).flatMap((walk) => steps.map((s) => [...walk, s]))

describe("KPT1: a pace and a sentence's row are one on both phones", () => {
  it("comes to the same on both and on home, whatever came first, and then sends nothing more", () => {
    const steps = [
      "shows",
      "runs",
      "clears",
      "drops",
      "reads",
      "sends",
    ] as const
    for (const { walk, met } of walks(
      steps.flatMap((step) => [`a ${step}`, `b ${step}`] as const),
      3
    ).flatMap((each) => [
      { walk: each, met: false },
      { walk: each, met: true },
    ])) {
      const home: Home = new Map()
      const [a, b] = [phone(home), phone(home)]
      a.shows("s:1")
      a.runs("juda")
      if (met) meet(a, b)
      for (const step of walk) {
        const p = step.startsWith("a") ? a : b
        if (step.endsWith("shows")) p.shows("s:1", true)
        else if (step.endsWith("runs")) p.runs("juda", 1.2)
        else if (step.endsWith("clears")) p.clears()
        else if (step.endsWith("drops")) p.store.prunePaces([])
        else if (step.endsWith("reads")) p.reads()
        else p.sends()
      }
      meet(a, b)
      const said = `${met ? "met, " : ""}${walk.join(", ")}`
      expect(a.sees(), said).toBe(b.sees())
      const settled = onHome(home)
      meet(a, b)
      expect(onHome(home), said).toBe(settled)
    }
  })

  it("counts on from the other's, and never one showing twice", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    a.shows("s:1", true)
    a.shows("s:1")
    a.sends()
    b.reads()
    b.shows("s:1", true)
    b.sends()
    meet(a, b)
    for (const p of [a, b])
      expect(p.store.tally()["s:1"]).toMatchObject({ shown: 3, read: 2 })
  })

  it("clears on both, a row the other hasn't sent too, and what is shown after counts from one", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    a.shows("s:1")
    meet(a, b)
    b.shows("s:1")
    b.shows("s:2")
    a.clears()
    a.shows("s:1")
    meet(a, b)
    for (const p of [a, b]) {
      expect(Object.keys(p.store.tally())).toEqual(["s:1"])
      expect(p.store.tally()["s:1"]?.shown).toBe(1)
    }
  })

  it("takes the other's row since a clear on one read, and counts on from it", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    for (let i = 0; i < 9; i += 1) b.shows("s:1")
    meet(b, a)
    a.clears()
    for (let i = 0; i < 5; i += 1) a.shows("s:1", true)
    a.reads()
    a.sends()
    const held = b.store.tally()
    b.reads()
    expect(b.sees()).toBe(a.sees())
    // A lesson open since before the clear holds the old row still.
    expect(b.store.tally(held)).toEqual(a.store.tally())
    b.shows("s:1")
    b.sends()
    expect(home.get("tally/s~3a~1")?.body).toMatchObject({ shown: 6, read: 5 })
  })

  it("clears a row the other phone's clock dated ahead of this one's", () => {
    const store = createReadAloudStore(memoryStorage())
    store.saveTally(noteShown({}, "s:1", "2026-12-23T18:00:05.000Z"))
    expect(store.clearTally("2026-12-23T18:00:00.000Z")).toBe(true)
    expect(store.tally()).toEqual({})
  })

  it("clears a row it had joined with one the other phone's clock dated ahead", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    // Each shows it once, about together: B's clock is three minutes ahead.
    a.store.saveTally(noteShown({}, "s:1", "2026-12-23T17:58:39.000Z"))
    b.store.saveTally(noteShown({}, "s:1", "2026-12-23T18:01:42.000Z"))
    b.reads()
    b.sends()
    a.reads()
    a.store.saveTally(
      noteShown(a.store.tally(), "s:1", "2026-12-23T18:00:10.000Z")
    )
    expect(a.store.clearTally("2026-12-23T18:00:41.000Z")).toBe(true)
    a.sends()
    meet(b, a)
    for (const p of [a, b]) expect(p.store.tally()).toEqual({})
  })

  it("doesn't bring back the pace of a word that started over", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    a.runs("juda", 1.4)
    a.runs("juda", 1.4)
    meet(a, b)
    a.store.prunePaces([])
    a.runs("juda", 0.9)
    meet(a, b)
    for (const p of [a, b])
      expect(p.store.paces()["juda"]).toEqual({
        factor: 0.9,
        seen: 1,
        again: 1,
      })
  })

  it("keeps its own, and still sends what home lacks, where the phone has no room for what it read", () => {
    const home: Home = new Map()
    const [a, b] = [phone(home), phone(home)]
    for (let i = 0; i < 2; i += 1) {
      a.shows("s:1")
      a.runs("juda")
    }
    a.sends()
    b.shows("s:1")
    b.runs("juda")
    b.shows("s:9")
    const own = b.sees()
    b.storage.full = true
    for (const kind of JOINED_KINDS)
      expect(
        joinFromHome(
          kind,
          [...home.values()].map(({ body }) => body),
          b.storage
        ).isKept
      ).toBe(false)
    expect(b.sees()).toBe(own)
    b.reads()
    b.sends()
    // Never its lower count or pace, and what home had none of all the same.
    expect(home.get("tally/s~3a~1")?.body).toMatchObject({ shown: 2 })
    expect(home.get("pace/juda")?.body).toMatchObject({ seen: 2 })
    expect(home.get("tally/s~3a~9")?.body).toMatchObject({ shown: 1 })
    b.storage.full = false
    meet(a, b)
    expect(a.store.tally()["s:1"]?.shown).toBe(2)
    expect(a.sees()).toBe(b.sees())
  })

  it("counts a word's reps on from home's in a lesson open since before the join", () => {
    const store = createReadAloudStore(memoryStorage())
    store.savePace("juda", { factor: 1, seen: 1 })
    store.joinPaces({ juda: { factor: 1.3, seen: 30 } })
    store.savePace("juda", { factor: 0.9, seen: 2 })
    store.savePace("juda", { factor: 0.8, seen: 3 })
    expect(store.paces()["juda"]).toEqual({ factor: 0.8, seen: 32 })
  })

  it("passes over what this build can't read, and keeps the phone's own", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.saveTally(noteShown({}, "s:1", tick()))
    const kept = storage.getItem(READ_ALOUD_STORAGE_KEYS.tally)
    const joined = joinFromHome(
      "tally",
      [null, { sentence: "s:2" }, { sentence: "s:1", shown: "many" }],
      storage
    )
    expect(joined.held).toEqual([])
    expect(joined.lacking).toHaveLength(1)
    expect(storage.getItem(READ_ALOUD_STORAGE_KEYS.tally)).toBe(kept)
  })
})
