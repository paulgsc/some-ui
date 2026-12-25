/**
 * The game bites kept on this phone (`../model`, `../runtime`): a bite is
 * kept whole or not at all, one the phone could not keep is held by the
 * store and tried again, nothing lets it go but Undo while it is held back,
 * no audio goes but a bite's the record says home holds (#2080), and an
 * unreadable record is copied aside, never written over (GW3, GB2).
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { KeyedStorage } from "@some-ui/core-utils"
import type { KeptBite } from "@some-ui/game-week"
import { addFailureSink } from "@some-ui/intent-kit"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { describe, expect, it, vi } from "vitest"

import {
  isMark,
  isReady,
  readGameBites,
  stepGameBites,
} from "@/lib/game-bites/model"
import type { GameBites, GameBitesPorts } from "@/lib/game-bites/runtime"
import { createGameBites, RETRY_MS } from "@/lib/game-bites/runtime"

const T0 = Date.UTC(2026, 10, 1, 21)

const bite = (id: string, holdUntil = T0 + 5_000): KeptBite => ({
  id,
  gameId: "401772981",
  at: new Date(T0).toISOString(),
  contentType: "audio/webm",
  durationMs: 4_000,
  fields: { how: "said-first", strip: "", watching: "1" },
  holdUntil,
})

/** What it was about, picked after it was said (paulgsc/server#536). */
const PICKED = {
  how: "said-first",
  scenario: "in.third-long",
  strip: "",
  watching: "1",
}

function memoryStorage(refuse = false): KeyedStorage & {
  map: Map<string, string>
  refuse: boolean
} {
  const map = new Map<string, string>()
  return {
    map,
    refuse,
    getItem: (key): string | null => map.get(key) ?? null,
    setItem(key, value): void {
      if (this.refuse) throw new Error("quota")
      map.set(key, value)
    },
    removeItem: (key): void => void map.delete(key),
  }
}

describe("the record of game bites", () => {
  it("adds a bite once", () => {
    const once = stepGameBites([], { kind: "kept", bite: bite("b1") }, T0)
    expect(once).toEqual([bite("b1")])
    if (typeof once === "string") throw new Error(once)
    expect(stepGameBites(once, { kind: "kept", bite: bite("b1") }, T0)).toBe(
      once
    )
  })

  it("says a held-back bite again, releases it, or throws it away", () => {
    const held = [bite("b1")]
    expect(
      stepGameBites(
        held,
        { kind: "amended", id: "b1", fields: PICKED, holdUntil: T0 + 9 },
        T0
      )
    ).toEqual([{ ...bite("b1"), fields: PICKED, holdUntil: T0 + 9 }])
    expect(stepGameBites(held, { kind: "released", id: "b1" }, T0)).toEqual([
      { ...bite("b1"), holdUntil: T0, wentAt: T0 },
    ])
    expect(stepGameBites(held, { kind: "undone", id: "b1" }, T0)).toEqual([])
  })

  it("refuses to change or throw away a bite on its way home", () => {
    const going = [{ ...bite("b1", T0), wentAt: T0 }]
    for (const event of [
      { kind: "amended", id: "b1", fields: {}, holdUntil: T0 + 1 },
      { kind: "undone", id: "b1" },
    ] as const) {
      expect(stepGameBites(going, event, T0)).toBe("on-its-way")
    }
    expect(stepGameBites(going, { kind: "released", id: "b1" }, T0)).toBe(going)
    expect(stepGameBites(going, { kind: "undone", id: "b9" }, T0)).toBe(
      "unknown"
    )
    expect(isReady(going[0] ?? bite("b1"))).toBe(true)
  })

  it("reads a note on its way only as a time", () => {
    const raw = JSON.stringify([{ ...bite("b1"), wentAt: "soon" }, bite("b2")])
    expect(readGameBites(raw)).toEqual({ value: [bite("b2")], whole: false })
  })

  it("notes on its way, once, every bite whose hold ran out, and the clock going back never takes it back (GWB25)", () => {
    const record = [bite("b1", T0), bite("b2", T0 + 20_000)]
    // Its hold run out, not yet noted: still held back, its Undo open.
    expect(isReady(bite("b1", T0))).toBe(false)
    const went = stepGameBites(record, { kind: "went" }, T0)
    if (typeof went === "string") throw new Error(went)
    expect(went).toEqual([
      { ...bite("b1", T0), wentAt: T0 },
      bite("b2", T0 + 20_000),
    ])
    // Noted once: a later pass changes nothing.
    expect(stepGameBites(went, { kind: "went" }, T0 + 1)).toBe(went)
    // The clock goes back: still on its way, its Undo still refused.
    for (const now of [T0 - 60_000, T0 - 1]) {
      expect(stepGameBites(went, { kind: "undone", id: "b1" }, now)).toBe(
        "on-its-way"
      )
      expect(stepGameBites(went, { kind: "went" }, now)).toBe(went)
    }
    // Home holds only what is on its way.
    const held = stepGameBites(
      went,
      { kind: "home-holds", ids: new Set(["b1", "b2"]) },
      T0 + 9_000
    )
    if (typeof held === "string") throw new Error(held)
    expect(held.map(({ homeSince }) => homeSince)).toEqual([
      T0 + 9_000,
      undefined,
    ])
  })

  it("reads no bite as an Undo's mark (C1826)", () => {
    expect(isMark({ id: "b1", undoneAt: T0 })).toBe(true)
    expect(isMark({ ...bite("b1"), undoneAt: T0 })).toBe(false)
  })

  it("reads back what it stored whole, and nothing else whole", () => {
    const stored = [bite("b1"), bite("b2")]
    expect(readGameBites(JSON.stringify(stored))).toEqual({
      value: stored,
      whole: true,
    })
    for (const raw of [
      "not json",
      "{}",
      JSON.stringify([{ ...bite("b1"), fields: { how: 1 } }]),
      JSON.stringify([{ ...bite("b1"), holdUntil: "soon" }]),
    ]) {
      expect(readGameBites(raw)?.whole ?? false).toBe(false)
    }
  })
})

/** A clock the test moves, with the timers it runs and the page's visibility. */
function world(start = T0): {
  ports: Pick<GameBitesPorts, "now" | "after" | "onVisibility">
  advance: (ms: number, timersRun?: boolean) => Promise<void>
  show: () => Promise<void>
} {
  const clock = fakeClock(start)
  const visibility = new Set<(hidden: boolean) => void>()
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
  }
  return {
    ports: {
      now: clock.now,
      after: clock.after,
      onVisibility: (listener): (() => void) => {
        visibility.add(listener)
        listener(false)
        return () => visibility.delete(listener)
      },
    },
    async advance(ms, timersRun = true): Promise<void> {
      clock.pass(ms, timersRun)
      await settle()
    },
    async show(): Promise<void> {
      for (const listener of visibility) listener(false)
      await settle()
    },
  }
}

describe("GB2: a record with entries this build can't read", () => {
  const RECORD = "some-ui:game-bites"
  const ASIDE = "some-ui:game-bites.unreadable."
  const NOTES = "some-ui:game-bites.keeping"
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
  }
  const open = (
    storage: KeyedStorage,
    shelf: BlobShelf = memoryShelf()
  ): GameBites => createGameBites({ storage, shelf, ...world().ports })

  it("keeps every bite it can read, and sets the rest aside, copied whole first", async () => {
    const storage = memoryStorage()
    const raw = JSON.stringify([bite("b1"), { id: "newer" }, bite("b2")])
    storage.map.set(RECORD, raw)
    const store = open(storage)
    await settle()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1", "b2"])
    expect(storage.map.get(`${ASIDE}1`)).toBe(raw)
    expect(store.unread()).toEqual({ bites: 1, whole: 0 })
  })

  it("brings back, once, the bites an earlier build set aside whole that it can keep and nobody undid (GWB26)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    await shelf.put("b3", new Blob(["3"]))
    await shelf.put("n1", new Blob(["n"]))
    // An earlier build moved the whole record aside, and its keeping notes.
    const copy = JSON.stringify([
      bite("b1"),
      // Its audio gone: a bite undone before Undo left a mark.
      bite("b2"),
      // Undone since, as the record's mark says.
      bite("b3"),
      // Home holds it: its audio may be gone, and it comes back all the same.
      { ...bite("b4"), wentAt: T0, homeSince: T0 + 1 },
      { id: "x" },
    ])
    storage.map.set(`${ASIDE}1`, copy)
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("n1")]))
    storage.map.set(RECORD, JSON.stringify([{ id: "b3", undoneAt: T0 }]))
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1", "b4", "n1"])
    // The copies stay as they were; what this build can't read is counted.
    expect(storage.map.get(`${ASIDE}1`)).toBe(copy)
    expect(store.unread()).toEqual({ bites: 1, whole: 0 })
    // Once: a later launch finds them in the record, and adds nothing.
    const again = open(storage, shelf)
    await settle()
    expect(again.getSnapshot().map(({ id }) => id)).toEqual(["b1", "b4", "n1"])
  })

  it("brings back a bite in both copies as the record's copy has it, not its note's", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    // The record's copy has what was said of it since the note was made.
    storage.map.set(
      `${ASIDE}1`,
      JSON.stringify([{ ...bite("b1"), fields: PICKED }])
    )
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b1")]))
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot()).toEqual([{ ...bite("b1"), fields: PICKED }])
  })

  it("brings back a bite in several copies of one kind as the last of them has it", async () => {
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    await shelf.put("b2", new Blob(["2"]))
    const storage = memoryStorage()
    storage.map.set(`${ASIDE}1`, JSON.stringify([bite("b1")]))
    storage.map.set(
      `${ASIDE}2`,
      JSON.stringify([{ ...bite("b1"), fields: PICKED }])
    )
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b2")]))
    storage.map.set(
      `${NOTES}.unreadable.2`,
      JSON.stringify([{ ...bite("b2"), fields: PICKED }])
    )
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot()).toEqual([
      { ...bite("b1"), fields: PICKED },
      { ...bite("b2"), fields: PICKED },
    ])
  })

  it("takes off the saved copy of a bite the record marks undone, and never holds it again", async () => {
    const storage = memoryStorage()
    storage.map.set(RECORD, JSON.stringify([{ id: "b1", undoneAt: T0 }]))
    const shelf = memoryShelf()
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    await shelf.put("b1", new Blob(["1"]))
    const store = open(storage, shelf)
    await settle()
    expect(store.parked()).toBe(0)
    expect(store.getSnapshot()).toEqual([])
    expect(await shelf.ids()).not.toContain("parked:b1")
    // A copy whose removal never landed: the mark keeps it from coming back.
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    const again = open(storage, shelf)
    await settle()
    expect(again.parked()).toBe(0)
    expect(again.getSnapshot()).toEqual([])
    expect(await shelf.ids()).not.toContain("parked:b1")
  })

  it("wakes for a restored bite's hold though storage won't write it back", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    storage.map.set(`${ASIDE}1`, JSON.stringify([bite("b1")]))
    storage.refuse = true
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await settle()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    expect(store.ready()).toEqual([])
    await clock.advance(5_000)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
  })

  it("leaves a noted bite with a saved copy to that copy, not the older note", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    // The note is the bite as kept; the saved copy has what was said since.
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b1")]))
    await shelf.put(
      "parked:b1",
      new Blob([JSON.stringify({ ...bite("b1"), fields: PICKED })])
    )
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot()).toEqual([])
    expect(store.parked()).toBe(1)
    await expect(shelf.ids()).resolves.toContain("parked:b1")
  })

  it("brings a noted bite back from a set-aside note when its saved copy can't be read", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b1")]))
    // Another build's copy: it names the bite but can't be read as one.
    await shelf.put(
      "parked:b1",
      new Blob([JSON.stringify({ id: "b1", newer: true })])
    )
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    // The copy it can't read stays as found.
    await expect(shelf.ids()).resolves.toContain("parked:b1")
  })

  it("leaves a set-aside note to its saved copy when the shelf won't read the copy at first", async () => {
    const storage = memoryStorage()
    const base = memoryShelf()
    await base.put("b1", new Blob(["1"]))
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b1")]))
    await base.put(
      "parked:b1",
      new Blob([JSON.stringify({ ...bite("b1"), fields: PICKED })])
    )
    let refusals = 1
    const shelf: BlobShelf = {
      ...base,
      get: (key) => {
        if (key === "parked:b1" && refusals > 0) {
          refusals -= 1
          return Promise.reject(new Error("not now"))
        }
        return base.get(key)
      },
    }
    const store = open(storage, shelf)
    await settle()
    // The saved copy, with what was said since, is held; nothing is lost.
    expect(store.getSnapshot()).toEqual([])
    expect(store.parked()).toBe(1)
    await expect(base.ids()).resolves.toContain("parked:b1")
  })

  it("leaves the saved copy of a kept bite when it can't be read, or reads as another bite", async () => {
    for (const copy of ["refused", "another"] as const) {
      const storage = memoryStorage()
      storage.map.set(RECORD, JSON.stringify([bite("b1")]))
      const base = memoryShelf()
      await base.put("b1", new Blob(["1"]))
      await base.put("parked:b1", new Blob([JSON.stringify(bite("b2"))]))
      const shelf: BlobShelf = {
        ...base,
        get: (key) =>
          copy === "refused" && key === "parked:b1"
            ? Promise.reject(new Error("not now"))
            : base.get(key),
      }
      const store = open(storage, shelf)
      await settle()
      expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
      await expect(base.ids()).resolves.toContain("parked:b1")
    }
  })

  it("brings a kept bite back from a set-aside record, its leftover saved copy taken off", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["1"]))
    storage.map.set(
      `${ASIDE}1`,
      JSON.stringify([{ ...bite("b1"), fields: PICKED }])
    )
    // The copy a keep left behind: older than the record's, as is the note.
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    storage.map.set(`${NOTES}.unreadable.1`, JSON.stringify([bite("b1")]))
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot()).toEqual([{ ...bite("b1"), fields: PICKED }])
    expect(store.parked()).toBe(0)
    await expect(shelf.ids()).resolves.not.toContain("parked:b1")
  })

  it("never brings back a bite undone since, its mark in the record (C1826)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const store = open(storage, shelf)
    await store.keep(bite("b1"), new Blob(["1"]))
    const raw = storage.map.get(RECORD) ?? "[]"
    await expect(store.undo("b1")).resolves.toBe("undone")
    // Its mark, never its fields or audio.
    expect(JSON.parse(storage.map.get(RECORD) ?? "[]")).toEqual([
      { id: "b1", undoneAt: T0 },
    ])
    expect(store.getSnapshot()).toEqual([])
    // An earlier build set aside the record from before the Undo; the audio
    // stayed on the shelf (its removal refused). It never comes back.
    storage.map.set(`${ASIDE}1`, raw)
    await shelf.put("b1", new Blob(["1"]))
    const again = open(storage, shelf)
    await settle()
    expect(again.getSnapshot()).toEqual([])
    expect(again.unread()).toEqual({ bites: 0, whole: 0 })
  })

  it("never brings back a bite undone, when its mark is only in a copy set aside after it", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    // Its audio stayed on the shelf (its removal refused).
    await shelf.put("b1", new Blob(["1"]))
    // An older copy holds the bite; a later one, the record with its mark.
    storage.map.set(`${ASIDE}1`, JSON.stringify([bite("b1")]))
    storage.map.set(`${ASIDE}2`, JSON.stringify([{ id: "b1", undoneAt: T0 }]))
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot()).toEqual([])
  })

  it("never writes over keeping notes it can neither read whole nor copy aside", async () => {
    const storage = memoryStorage()
    const notes = JSON.stringify([bite("k0"), { id: "newer" }])
    storage.map.set(NOTES, notes)
    // Nearly full: a key already there can be written over, a new one (the
    // copy aside) can't.
    const write = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (!storage.map.has(key) && key !== RECORD) throw new Error("quota")
      write(key, value)
    }
    const store = open(storage)
    await settle()
    await store.keep(bite("b1"), new Blob(["said"])).catch(() => undefined)
    await settle()
    expect(storage.map.get(NOTES)).toBe(notes)
    expect(store.parked()).toBe(1)
  })

  it("copies keeping notes it can't read whole aside, and counts what it can't read in them", async () => {
    const storage = memoryStorage()
    const notes = JSON.stringify([{ id: "newer" }])
    storage.map.set(NOTES, notes)
    const store = open(storage)
    await settle()
    await store.keep(bite("b1"), new Blob(["said"]))
    await settle()
    expect(storage.map.get(`${NOTES}.unreadable.1`)).toBe(notes)
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    expect(store.unread()).toEqual({ bites: 1, whole: 0 })
  })

  /** Storage that rewrites a key it holds, and adds none: too full to copy aside. */
  const cramped = (
    entries: ReadonlyArray<readonly [string, string]>
  ): ReturnType<typeof memoryStorage> => {
    const storage = memoryStorage()
    for (const [key, value] of entries) storage.map.set(key, value)
    const write = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (!storage.map.has(key)) throw new Error("quota")
      write(key, value)
    }
    return storage
  }

  it("never writes over a record it can neither read whole nor copy aside, and counts what stays in it", async () => {
    const raw = JSON.stringify([bite("b1"), { id: "newer" }])
    const storage = cramped([
      [RECORD, raw],
      [NOTES, "[]"],
    ])
    const store = open(storage)
    await settle()
    await store.keep(bite("b2"), new Blob(["said"])).catch(() => undefined)
    await settle()
    expect(storage.map.get(RECORD)).toBe(raw)
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    expect(store.unread()).toEqual({ bites: 1, whole: 0 })
  })

  it("never writes over a record it can't copy aside, whichever call writes it", async () => {
    const raw = JSON.stringify([bite("b1", T0 + 600_000), { id: "newer" }])
    for (const call of ["undo", "release", "amend"] as const) {
      const storage = cramped([
        [RECORD, raw],
        [NOTES, "[]"],
      ])
      const store = open(storage)
      await settle()
      const done =
        call === "amend"
          ? store.amend("b1", PICKED, T0 + 5_000)
          : store[call]("b1")
      await Promise.resolve(done).catch(() => undefined)
      await settle()
      expect(storage.map.get(RECORD), call).toBe(raw)
    }
  })

  it("copies aside what lands in the record after launch before a write goes over it", async () => {
    const storage = memoryStorage()
    const store = open(storage)
    await settle()
    // Another tab, or a newer build in it, writes an entry this one can't read.
    const raw = JSON.stringify([{ id: "newer" }])
    storage.map.set(RECORD, raw)
    await store.keep(bite("b2"), new Blob(["said"]))
    expect(storage.map.get(`${ASIDE}1`)).toBe(raw)
  })

  it("counts a value still in place and its copy aside once", () => {
    const storage = memoryStorage()
    storage.map.set(RECORD, "{torn")
    storage.map.set(`${ASIDE}1`, "{torn")
    expect(open(storage).unread()).toEqual({ bites: 0, whole: 1 })
  })

  it("adds a noted bite to the record only from notes it can clear after", async () => {
    const notes = JSON.stringify([bite("k0"), { id: "newer" }])
    const shelf = memoryShelf()
    await shelf.put("k0", new Blob(["said"]))
    const storage = cramped([
      [RECORD, "[]"],
      [NOTES, notes],
    ])
    const store = open(storage, shelf)
    await settle()
    // Left as found, so no note can bring a bite back after its Undo.
    expect(store.getSnapshot()).toEqual([])
    expect(storage.map.get(NOTES)).toBe(notes)
  })

  it("adds every noted bite it can read to the record, the notes copied aside first", async () => {
    const notes = JSON.stringify([bite("k0"), { id: "newer" }])
    const shelf = memoryShelf()
    await shelf.put("k0", new Blob(["said"]))
    const storage = memoryStorage()
    storage.map.set(NOTES, notes)
    const store = open(storage, shelf)
    await settle()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["k0"])
    expect(storage.map.get(`${NOTES}.unreadable.1`)).toBe(notes)
    expect(storage.map.get(NOTES)).toBe("[]")
  })

  it("counts a copy it can't read at all apart, and an entry by its id once across copies", () => {
    const storage = memoryStorage()
    storage.map.set(`${ASIDE}1`, '[{"id":"n","v":1}')
    storage.map.set(`${ASIDE}2`, JSON.stringify([{ id: "n", v: 1 }]))
    storage.map.set(`${ASIDE}3`, JSON.stringify([{ id: "n", v: 2 }, {}]))
    expect(open(storage).unread()).toEqual({ bites: 2, whole: 1 })
  })
})

describe("GB2: a bite storage refused, across a restart (GWB20)", () => {
  const relaunch = async (
    storage: KeyedStorage,
    shelf: ReturnType<typeof memoryShelf>
  ): Promise<{ store: GameBites; clock: ReturnType<typeof world> }> => {
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await clock.advance(0)
    return { store, clock }
  }

  it("finds a saved bite again, with what was said of it since, and keeps it once storage has room", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const first = createGameBites({ storage, shelf, ...world().ports })
    await expect(
      first.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    ).resolves.toBe("saved")
    await first.amend("b1", PICKED, T0 + 5_000)

    // The app is closed and opened again, storage still full.
    const { store, clock } = await relaunch(storage, shelf)
    expect(store.places()).toEqual([
      {
        kind: "parked",
        bite: { ...bite("b1"), fields: PICKED, holdUntil: T0 + 5_000 },
      },
    ])
    expect(store.parked()).toBe(1)
    storage.refuse = false
    await clock.show()
    expect(store.getSnapshot()).toEqual([
      { ...bite("b1"), fields: PICKED, holdUntil: T0 + 5_000 },
    ])
    await expect(shelf.ids()).resolves.toEqual(["b1"])
    await expect(store.audio("b1")).resolves.toBeInstanceOf(Blob)
  })

  it("keeps a saved bite's audio through a try that fails at the record", async () => {
    const storage = memoryStorage()
    // Room for the keeping note, none for the record.
    const write = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (key === "some-ui:game-bites") throw new Error("quota")
      write(key, value)
    }
    const shelf = memoryShelf()
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await expect(store.keep(bite("b1"), new Blob(["said"]))).resolves.toBe(
      "saved"
    )
    await clock.show()
    expect(store.parked()).toBe(1)
    await expect(shelf.ids()).resolves.toEqual(["b1", "parked:b1"])
  })

  it("saves a bite held in memory on the shelf once the shelf has room", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    let full = true
    const put = shelf.put
    shelf.put = (id, blob): Promise<void> =>
      full ? Promise.reject(new ShelfFullError()) : put(id, blob)
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await expect(store.keep(bite("b1"), new Blob(["said"]))).rejects.toThrow()
    expect([store.parked(), store.unkept()]).toEqual([0, 1])
    full = false
    await clock.show()
    expect([store.parked(), store.unkept()]).toEqual([1, 0])
  })

  it("finds every saved bite again even when the record won't take a noted one", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    // b1 was noted and its audio written when the app was killed; b2 was
    // saved on the shelf; the record now refuses every write.
    storage.map.set("some-ui:game-bites.keeping", JSON.stringify([bite("b1")]))
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("b2", new Blob(["said"]))
    await shelf.put("parked:b2", new Blob([JSON.stringify(bite("b2"))]))
    const write = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (key === "some-ui:game-bites") throw new Error("quota")
      write(key, value)
    }
    const { store } = await relaunch(storage, shelf)
    expect(store.places()).toContainEqual({ kind: "parked", bite: bite("b2") })
  })

  it("takes a kept bite's leftover saved copy with it on Undo", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await store.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    // Kept on the next try, but the shelf won't let its saved copy go.
    const remove = shelf.remove
    shelf.remove = (): Promise<void> => Promise.reject(new Error("blocked"))
    storage.refuse = false
    await clock.show()
    expect(store.isKept("b1")).toBe(true)
    await expect(shelf.ids()).resolves.toEqual(["b1", "parked:b1"])
    shelf.remove = remove
    await store.undo("b1")
    await expect(shelf.ids()).resolves.toEqual([])
  })

  it("takes a saved copy off before Undo lets a kept bite go, so a kill can't bring it back", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await store.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    const remove = shelf.remove
    shelf.remove = (): Promise<void> => Promise.reject(new Error("blocked"))
    storage.refuse = false
    await clock.show()
    // The copy stays; the app is killed after the record lets the bite go,
    // before its audio goes.
    shelf.remove = (ids): Promise<void> =>
      ids.includes("b1") ? new Promise(() => undefined) : remove(ids)
    void store.undo("b1")
    await clock.advance(0)
    shelf.remove = remove
    const { store: again } = await relaunch(storage, shelf)
    expect(again.places()).toEqual([])
  })

  it("leaves a noted bite saved on the shelf to its copy, with what was said since", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set(
      "some-ui:game-bites.keeping",
      JSON.stringify([bite("b1", T0 + 600_000)])
    )
    const answered = { ...bite("b1", T0 + 5_000), fields: PICKED }
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("parked:b1", new Blob([JSON.stringify(answered)]))
    const { store, clock } = await relaunch(storage, shelf)
    await clock.show()
    expect(store.getSnapshot()).toEqual([answered])
  })

  it("takes back the audio of a save whose copy the shelf refused", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const put = shelf.put
    shelf.put = (id, blob): Promise<void> =>
      id.startsWith("parked:")
        ? Promise.reject(new ShelfFullError())
        : put(id, blob)
    const store = createGameBites({ storage, shelf, ...world().ports })
    await expect(store.keep(bite("b1"), new Blob(["said"]))).rejects.toThrow()
    await expect(shelf.ids()).resolves.toEqual([])
    expect(store.unkept()).toBe(1)
  })

  it("reads every other saved copy when the shelf won't read one", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    for (const id of ["b1", "b2"]) {
      await shelf.put(id, new Blob(["said"]))
      await shelf.put(`parked:${id}`, new Blob([JSON.stringify(bite(id))]))
    }
    const get = shelf.get
    shelf.get = (id): Promise<Blob | null> =>
      id === "parked:b1" ? Promise.reject(new Error("blocked")) : get(id)
    const { store } = await relaunch(storage, shelf)
    expect(store.places().map(({ bite: { id } }) => id)).toEqual(["b2"])
  })

  it("lets an undone bite go though the shelf won't let its audio go", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const store = createGameBites({ storage, shelf, ...world().ports })
    await store.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    shelf.remove = (ids): Promise<void> =>
      ids.includes("b1")
        ? Promise.reject(new Error("blocked"))
        : Promise.resolve()
    await expect(store.undo("b1")).resolves.toBe("undone")
    expect(store.getSnapshot()).toEqual([])
  })

  it("never brings back an undone bite held in memory whose keep left a note behind", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const write = storage.setItem.bind(storage)
    let refusing = true
    let notes = 0
    // The record refused; the keeping note written, then its clear refused.
    storage.setItem = (key, value): void => {
      if (refusing && key === "some-ui:game-bites") throw new Error("quota")
      if (refusing && key === "some-ui:game-bites.keeping" && ++notes > 1)
        throw new Error("quota")
      write(key, value)
    }
    // The audio's take-back and the save both refused.
    const put = shelf.put
    shelf.put = (id, blob): Promise<void> =>
      id.startsWith("parked:")
        ? Promise.reject(new ShelfFullError())
        : put(id, blob)
    shelf.remove = (): Promise<void> => Promise.reject(new Error("blocked"))
    const store = createGameBites({ storage, shelf, ...world().ports })
    await expect(
      store.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    ).rejects.toThrow()
    expect(store.unkept()).toBe(1)
    refusing = false
    await expect(store.undo("b1")).resolves.toBe("undone")
    const again = createGameBites({ storage, shelf, ...world().ports })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(again.getSnapshot()).toEqual([])
  })

  it("refuses an Undo, changing nothing, when storage won't drop the bite's leftover note", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set(
      "some-ui:game-bites",
      JSON.stringify([bite("b1", T0 + 600_000)])
    )
    await shelf.put("b1", new Blob(["said"]))
    const store = createGameBites({ storage, shelf, ...world().ports })
    await new Promise((resolve) => setTimeout(resolve, 0))
    storage.map.set(
      "some-ui:game-bites.keeping",
      JSON.stringify([bite("b1", T0 + 600_000)])
    )
    const write = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (key === "some-ui:game-bites.keeping") throw new Error("quota")
      write(key, value)
    }
    await expect(store.undo("b1")).rejects.toThrow()
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
  })

  it("takes a kept bite's leftover keeping note off before Undo lets it go", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set(
      "some-ui:game-bites",
      JSON.stringify([bite("b1", T0 + 600_000)])
    )
    await shelf.put("b1", new Blob(["said"]))
    const store = createGameBites({ storage, shelf, ...world().ports })
    await new Promise((resolve) => setTimeout(resolve, 0))
    // Left after launch by a keep whose note clear storage refused.
    storage.map.set(
      "some-ui:game-bites.keeping",
      JSON.stringify([bite("b1", T0 + 600_000)])
    )
    // Killed after the record lets the bite go, before its audio goes.
    shelf.remove = (ids): Promise<void> =>
      ids.includes("b1") ? new Promise(() => undefined) : Promise.resolve()
    void store.undo("b1")
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(storage.map.get("some-ui:game-bites.keeping")).toBe("[]")
  })

  it("leaves a saved copy whose audio is gone as found, and holds nothing for it", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    const { store } = await relaunch(storage, shelf)
    expect(store.places()).toEqual([])
    await expect(shelf.ids()).resolves.toEqual(["parked:b1"])
  })

  it("never brings back a saved bite that was undone", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const first = createGameBites({ storage, shelf, ...world().ports })
    await first.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    await first.undo("b1")
    await expect(shelf.ids()).resolves.toEqual([])
    const { store } = await relaunch(storage, shelf)
    expect(store.places()).toEqual([])
  })

  it("refuses an Undo of a saved bite the shelf won't let go, changing nothing", async () => {
    const storage = memoryStorage(true)
    const shelf = memoryShelf()
    const store = createGameBites({ storage, shelf, ...world().ports })
    await store.keep(bite("b1", T0 + 600_000), new Blob(["said"]))
    shelf.remove = (): Promise<void> => Promise.reject(new Error("blocked"))
    await expect(store.undo("b1")).rejects.toThrow()
    expect(store.places().map(({ kind }) => kind)).toEqual(["parked"])
  })

  it("brings a noted bite back from its note when its saved copy isn't that bite's (GWB29)", async () => {
    // Another build's copy, which reads as no bite, or one that reads as
    // another bite.
    for (const copy of [
      '{"id":"b1","newer":true}',
      JSON.stringify(bite("b2")),
    ]) {
      const storage = memoryStorage()
      const shelf = memoryShelf()
      storage.map.set(
        "some-ui:game-bites.keeping",
        JSON.stringify([bite("b1")])
      )
      await shelf.put("b1", new Blob(["said"]))
      await shelf.put("parked:b1", new Blob([copy]))
      const { store } = await relaunch(storage, shelf)
      expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
      await expect(shelf.ids()).resolves.toContain("parked:b1")
    }
  })

  it("keeps a noted bite's note while the shelf won't read its saved copy (GWB29)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const note = JSON.stringify([bite("b1")])
    storage.map.set("some-ui:game-bites.keeping", note)
    const answered = { ...bite("b1"), fields: PICKED }
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("parked:b1", new Blob([JSON.stringify(answered)]))
    const get = shelf.get
    shelf.get = (key): Promise<Blob | null> =>
      key === "parked:b1" ? Promise.reject(new Error("not now")) : get(key)
    await relaunch(storage, shelf)
    // Nothing of it goes: the note, its copy and its audio stay.
    expect(storage.map.get("some-ui:game-bites.keeping")).toBe(note)
    await expect(shelf.ids()).resolves.toEqual(["b1", "parked:b1"])
    // A launch whose shelf reads it holds the copy, with what was said.
    shelf.get = get
    const { store, clock } = await relaunch(storage, shelf)
    await clock.show()
    expect(store.getSnapshot()).toEqual([answered])
  })

  it("clears the note of an undone bite though the shelf won't read its saved copy (GWB29)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set(
      "some-ui:game-bites",
      JSON.stringify([{ id: "b1", undoneAt: T0 }])
    )
    storage.map.set("some-ui:game-bites.keeping", JSON.stringify([bite("b1")]))
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    const get = shelf.get
    shelf.get = (key): Promise<Blob | null> =>
      key === "parked:b1" ? Promise.reject(new Error("not now")) : get(key)
    const { store } = await relaunch(storage, shelf)
    // Undone stays undone: no note left to show it as being kept.
    expect(store.places()).toEqual([])
    expect(storage.map.get("some-ui:game-bites.keeping")).toBe("[]")
  })

  it("takes off the saved copy of a bite the record already has, and leaves one it can't read", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set("some-ui:game-bites", JSON.stringify([bite("b1")]))
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("parked:b1", new Blob([JSON.stringify(bite("b1"))]))
    await shelf.put("b2", new Blob(["said"]))
    await shelf.put("parked:b2", new Blob(['{"id":"b2","newer":true}']))
    const { store } = await relaunch(storage, shelf)
    expect(store.places().map(({ bite: { id } }) => id)).toEqual(["b1"])
    await expect(shelf.ids()).resolves.toEqual(["b1", "b2", "parked:b2"])
  })
})

describe("createGameBites", () => {
  it("keeps the audio and the record together, and a later launch reads them", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const store = createGameBites({ storage, shelf, ...world().ports })
    await store.keep(bite("b1"), new Blob(["said"]))
    const again = createGameBites({
      storage,
      shelf,
      ...world(T0 + 10_000).ports,
    })
    // Its hold ran out while the app was closed: the launch notes it on its way.
    expect(again.getSnapshot()).toEqual([
      { ...bite("b1"), wentAt: T0 + 10_000 },
    ])
    expect(again.ready().map(({ id }) => id)).toEqual(["b1"])
    await expect(again.audio("b1")).resolves.toBeInstanceOf(Blob)
  })

  it("keeps nothing in the record it cannot keep whole: saves the bite on the shelf, or holds it in memory when the shelf refuses too", async () => {
    const shelf = memoryShelf()
    const noRecord = createGameBites({
      storage: memoryStorage(true),
      shelf,
      ...world().ports,
    })
    await expect(noRecord.keep(bite("b1"), new Blob(["x"]))).resolves.toBe(
      "saved"
    )
    expect(noRecord.getSnapshot()).toEqual([])
    await expect(shelf.ids()).resolves.toEqual(["b1", "parked:b1"])
    expect([noRecord.parked(), noRecord.unkept()]).toEqual([1, 0])

    const full = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf({ full: true }),
      ...world().ports,
    })
    await expect(full.keep(bite("b1"), new Blob(["x"]))).rejects.toThrow()
    expect(full.getSnapshot()).toEqual([])
    expect([full.parked(), full.unkept()]).toEqual([0, 1])
  })

  it("keeps a held bite once the phone can, on its timer or when the page comes back", async () => {
    for (const comeBack of ["timer", "shown"] as const) {
      const storage = memoryStorage(true)
      const shelf = memoryShelf()
      const clock = world()
      const store = createGameBites({ storage, shelf, ...clock.ports })
      let heard = 0
      store.subscribe(() => (heard += 1))
      await expect(store.keep(bite("b1"), new Blob(["x"]))).resolves.toBe(
        "saved"
      )
      await clock.advance(RETRY_MS)
      expect(store.parked()).toBe(1)
      expect(store.isKept("b1")).toBe(false)
      storage.refuse = false
      heard = 0
      if (comeBack === "timer") await clock.advance(RETRY_MS)
      else await clock.show()
      expect(store.parked()).toBe(0)
      expect(store.isKept("b1")).toBe(true)
      expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
      // The saved copy goes; the audio stays, the record naming it.
      await expect(shelf.ids()).resolves.toEqual(["b1"])
      expect(heard).toBeGreaterThan(0)
    }
  })

  it("tries a held bite again when the page comes back, though noting holds failed (GWB25)", async () => {
    const storage = memoryStorage(true)
    const clock = world()
    // The next two clock reads fail: the wake's, then the noting's.
    let broken = 0
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
      now: (): number => {
        if (broken === 0) return clock.ports.now()
        broken -= 1
        throw new Error("the clock")
      },
    })
    await expect(store.keep(bite("b1"), new Blob(["x"]))).resolves.toBe("saved")
    const said: Array<string> = []
    const stop = addFailureSink(({ port }) => said.push(port))
    storage.refuse = false
    broken = 2
    await clock.show()
    stop()
    expect(said).toEqual(["game bites wake", "game bites (on its way)"])
    // Tried at once, not left to its retry.
    expect(store.isKept("b1")).toBe(true)
  })

  it("applies an answer and Undo to a bite it holds (A6)", async () => {
    const storage = memoryStorage(true)
    const clock = world()
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
    })
    const kept = store.keep(bite("b1", T0 + 600_000), new Blob(["x"]))
    const answered = store.amend("b1", PICKED, T0 + 5_000)
    await expect(kept).resolves.toBe("saved")
    await expect(answered).resolves.toBe("noted")
    storage.refuse = false
    await clock.show()
    expect(store.getSnapshot()).toEqual([
      { ...bite("b1"), fields: PICKED, holdUntil: T0 + 5_000 },
    ])

    storage.refuse = true
    await expect(store.keep(bite("b2"), new Blob(["y"]))).resolves.toBe("saved")
    await store.undo("b2")
    expect([store.parked(), store.unkept()]).toEqual([0, 0])
  })

  // GB1 (promise, with packages/ui/game-week's machine table): the store
  // keeps what a bite said first is amended with whole, so it stays
  // `said-first` with or without the scenario picked after it, whether the
  // keep landed or was refused and held to try again.
  it("GB1: keeps an answered bite said first saying so, kept or held", async () => {
    const answers = {
      Later: bite("b1").fields,
      "picked an offer card": { ...PICKED, seq: "41", context: "3rd & 9" },
      "picked just happened": { ...PICKED, scenario: "in.big-play" },
      "picked every scenario": { ...PICKED, scenario: "post.result" },
    }
    for (const refused of [false, true]) {
      for (const fields of Object.values(answers)) {
        const storage = memoryStorage(refused)
        const clock = world()
        const store = createGameBites({
          storage,
          shelf: memoryShelf(),
          ...clock.ports,
        })
        await store
          .keep(bite("b1", T0 + 600_000), new Blob(["x"]))
          .catch(() => undefined)
        await expect(store.amend("b1", fields, T0 + 5_000)).resolves.toBe(
          "noted"
        )
        storage.refuse = false
        await clock.show()
        const kept = store.getSnapshot().map((each) => each.fields)
        expect(kept).toEqual([fields])
        expect(kept.map(({ how }) => how)).toEqual(["said-first"])
      }
    }
  })

  it("Undo throws away a bite it holds only while the bite's hold lasts", async () => {
    const storage = memoryStorage(true)
    const clock = world()
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await expect(store.keep(bite("b1"), new Blob(["x"]))).resolves.toBe("saved")
    await clock.advance(5_000)
    await expect(store.undo("b1")).resolves.toBe("on-its-way")
    expect(store.parked()).toBe(1)
    storage.refuse = false
    await clock.show()
    expect(store.isKept("b1")).toBe(true)
  })

  it("answers an answer that comes after the hold as too late, changing nothing", async () => {
    for (const keptFirst of [true, false]) {
      const storage = memoryStorage(!keptFirst)
      const clock = world()
      const store = createGameBites({
        storage,
        shelf: memoryShelf(),
        ...clock.ports,
      })
      await store.keep(bite("b1"), new Blob(["x"])).catch(() => undefined)
      await clock.advance(5_000)
      await expect(store.amend("b1", PICKED, T0 + 10_000)).resolves.toBe(
        "on-its-way"
      )
      storage.refuse = false
      await clock.show()
      // Unchanged but for being noted on its way, its hold run out.
      expect(store.getSnapshot()).toEqual([
        { ...bite("b1"), wentAt: T0 + 5_000 },
      ])
      await expect(store.amend("b9", {}, T0 + 10_000)).rejects.toThrow()
    }
  })

  it("runs calls in the order made: an Undo right after a keep finds the bite", async () => {
    const shelf = memoryShelf()
    const store = createGameBites({
      storage: memoryStorage(),
      shelf,
      ...world().ports,
    })
    const kept = store.keep(bite("b1"), new Blob(["x"]))
    const undone = store.undo("b1")
    await Promise.all([kept, undone])
    expect(store.getSnapshot()).toEqual([])
    expect(await shelf.ids()).toEqual([])
  })

  it("holds a bite back until released, then never lets it go", async () => {
    const clock = world()
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    expect(store.ready()).toEqual([])
    await store.release("b1")
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    await clock.advance(1)
    await expect(store.undo("b1")).resolves.toBe("on-its-way")
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
  })

  it("lets a bite's audio go once home holds it, and keeps its record saying since when (#2080)", async () => {
    const clock = world()
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.keep(bite("b2"), new Blob(["y"]))
    await store.release("b1")
    await store.release("b2")
    await clock.advance(1)
    await store.letGo(new Set(["b1"]))
    expect(store.getSnapshot()).toEqual([
      { ...bite("b1"), holdUntil: T0, wentAt: T0, homeSince: T0 + 1 },
      { ...bite("b2"), holdUntil: T0, wentAt: T0 },
    ])
    expect(await shelf.ids()).toEqual(["b2"])
    expect(store.ready().map(({ id }) => id)).toEqual(["b2"])
    // A later answer keeps the first time; a later launch reads it back.
    await clock.advance(1)
    await store.letGo(new Set(["b1"]))
    const again = createGameBites({ storage, shelf, ...clock.ports })
    expect(again.getSnapshot()[0]).toMatchObject({ homeSince: T0 + 1 })
  })

  it("lets nothing go that home doesn't hold, that is still held back, or that the record doesn't name", async () => {
    const shelf = memoryShelf()
    await shelf.put("b9", new Blob(["unnamed"]))
    const store = createGameBites({
      storage: memoryStorage(),
      shelf,
      ...world().ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.keep(bite("b2"), new Blob(["y"]))
    await store.release("b2")
    // b1 is still held back for Undo; b9 is on the shelf, named by no record.
    await store.letGo(new Set(["b1", "b9"]))
    expect(store.getSnapshot().some((b) => "homeSince" in b)).toBe(false)
    expect((await shelf.ids()).sort()).toEqual(["b1", "b2", "b9"])
  })

  it("lets the audio go at the next call when the first removal failed", async () => {
    const clock = world()
    const storage = memoryStorage()
    const shelf = memoryShelf()
    let failing = true
    const removing: BlobShelf = {
      ...shelf,
      remove: (ids): Promise<void> =>
        failing ? Promise.reject(new Error("blocked")) : shelf.remove(ids),
    }
    const store = createGameBites({ storage, shelf: removing, ...clock.ports })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.keep(bite("b2"), new Blob(["y"]))
    await store.release("b1")
    await store.release("b2")
    await clock.advance(1)
    expect(await store.letGo(new Set(["b1"]))).toBe(false)
    expect((await shelf.ids()).sort()).toEqual(["b1", "b2"])
    failing = false
    expect(await store.letGo(new Set(["b1"]))).toBe(true)
    // Only the bite named goes; its record stays, saying since when.
    expect(await shelf.ids()).toEqual(["b2"])
    expect(store.getSnapshot()[0]).toMatchObject({
      id: "b1",
      homeSince: T0 + 1,
    })
  })

  it.each([true, false])(
    "HP1: a bite home A held, whose audio stayed, waits for home B to hold it, and is offered to it (app started again: %s, #4300)",
    async (restarted) => {
      const clock = world()
      const storage = memoryStorage()
      const shelf = memoryShelf()
      const blocked: BlobShelf = {
        ...shelf,
        remove: () => Promise.reject(new Error("blocked")),
      }
      let store = createGameBites({ storage, shelf: blocked, ...clock.ports })
      await store.keep(bite("b1"), new Blob(["x"]))
      await store.release("b1")
      await clock.advance(1)
      expect(await store.letGo(new Set(["b1"]))).toBe(false)
      if (restarted) store = createGameBites({ storage, shelf, ...clock.ports })
      // Known as the app starts, though B holds nothing yet.
      if (restarted)
        await vi.waitFor(() => {
          expect(store.owed().map(({ id }) => id)).toEqual(["b1"])
        })
      // B holds another note, and not this one.
      await store.letGo(new Set(["another"]))
      expect(await shelf.ids()).toEqual(["b1"])
      expect(store.owed().map(({ id }) => id)).toEqual(["b1"])
      if (!restarted) return
      await store.letGo(new Set(["b1"]))
      expect(await shelf.ids()).toEqual([])
      expect(store.owed()).toEqual([])
    }
  )

  it("tells its readers whether a bite home holds is still here once its let-go ends, done or failed (#4348)", async () => {
    const clock = world()
    const shelf = memoryShelf()
    const { remove } = shelf
    shelf.remove = (): Promise<void> => Promise.reject(new Error("blocked"))
    const store = createGameBites({
      storage: memoryStorage(),
      shelf,
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.release("b1")
    await clock.advance(1)
    let told: boolean | null = null
    store.subscribe(() => {
      told = store.shelved("b1")
    })
    expect(await store.letGo(new Set(["b1"]))).toBe(false)
    expect(told).toBe(true)
    shelf.remove = remove
    expect(await store.letGo(new Set(["b1"]))).toBe(true)
    expect(told).toBe(false)
  })

  it("tells its readers when a let-go is the first to read the shelf, with nothing left on it (#4348)", async () => {
    const clock = world()
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const before = createGameBites({ storage, shelf, ...clock.ports })
    await before.keep(bite("b1"), new Blob(["x"]))
    await before.release("b1")
    await clock.advance(1)
    expect(await before.letGo(new Set(["b1"]))).toBe(true)
    // The launch's own read fails.
    const { ids } = shelf
    shelf.ids = (): Promise<never> => Promise.reject(new Error("blocked"))
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await clock.advance(1)
    expect(store.shelved("b1")).toBeNull()
    shelf.ids = ids
    let told: boolean | null = null
    store.subscribe(() => {
      told = store.shelved("b1")
    })
    await store.letGo(new Set(["b1"]))
    expect(told).toBe(false)
  })

  it("tells its readers at launch what its shelf says, though the leftovers it brings back read it first (#4348)", async () => {
    const clock = world()
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const before = createGameBites({ storage, shelf, ...clock.ports })
    await before.keep(bite("b1"), new Blob(["x"]))
    await before.release("b1")
    await clock.advance(1)
    expect(await before.letGo(new Set(["b1"]))).toBe(true)
    // A note whose clear was cut short: recovery reads the shelf for it.
    storage.map.set("some-ui:game-bites.keeping", JSON.stringify([bite("b1")]))
    const store = createGameBites({ storage, shelf, ...clock.ports })
    let told: boolean | null = null
    store.subscribe(() => {
      told = store.shelved("b1")
    })
    expect(store.shelved("b1")).toBeNull()
    await vi.waitFor(() => {
      expect(told).toBe(false)
    })
  })

  it("HP1: a phone paired anew while the shelf is read lets nothing go on the home before's word", async () => {
    const clock = world()
    const shelf = memoryShelf()
    let paired = "A"
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: {
        ...shelf,
        ids: () => {
          paired = "B"
          return shelf.ids()
        },
      },
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.release("b1")
    await clock.advance(1)
    paired = "A"
    expect(await store.letGo(new Set(["b1"]), () => paired === "A")).toBe(false)
    expect(await shelf.ids()).toEqual(["b1"])
    expect(store.owed().map(({ id }) => id)).toEqual(["b1"])
  })

  it("keeps the record of a bite home holds, even if the clock goes back", async () => {
    const clock = world()
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.release("b1")
    await clock.advance(1)
    await store.letGo(new Set(["b1"]))
    const marked = stepGameBites(
      store.getSnapshot(),
      { kind: "undone", id: "b1" },
      T0 - 60_000
    )
    expect(marked).toBe("on-its-way")
  })

  it("lets nothing go when its record was unreadable", async () => {
    const storage = memoryStorage()
    storage.map.set("some-ui:game-bites", "[{broken")
    const shelf = memoryShelf()
    await shelf.put("b1", new Blob(["said"]))
    const store = createGameBites({ storage, shelf, ...world().ports })
    await store.letGo(new Set(["b1"]))
    expect(await shelf.ids()).toEqual(["b1"])
  })

  it("lets no audio go when storage won't keep the record saying home holds it", async () => {
    const clock = world()
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await store.keep(bite("b1"), new Blob(["x"]))
    await store.release("b1")
    await clock.advance(1)
    storage.refuse = true
    await store.letGo(new Set(["b1"]))
    expect(await shelf.ids()).toEqual(["b1"])
    expect(store.getSnapshot()[0]).not.toHaveProperty("homeSince")
  })

  it("wakes its listeners when a hold runs out on its own (A4)", async () => {
    const clock = world()
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    let heard = 0
    store.subscribe(() => (heard += 1))
    await clock.advance(4_999)
    expect(heard).toBe(0)
    await clock.advance(1)
    expect(heard).toBe(1)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
  })

  it("keeps a bite on its way across a relaunch with the clock set back (GWB25)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    const clock = world()
    const store = createGameBites({ storage, shelf, ...clock.ports })
    await store.keep(bite("b1"), new Blob(["x"]))
    await clock.advance(5_000)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    // Relaunched with the device's clock a minute behind the hold.
    const back = world(T0 - 60_000)
    const again = createGameBites({ storage, shelf, ...back.ports })
    await back.advance(0)
    expect(again.ready().map(({ id }) => id)).toEqual(["b1"])
    await expect(again.undo("b1")).resolves.toBe("on-its-way")
  })

  it("notes a bite on its way at a hidden launch whose shelf won't be read (GWB25)", async () => {
    const storage = memoryStorage()
    storage.map.set("some-ui:game-bites", JSON.stringify([bite("b1")]))
    const clock = world(T0 + 10_000)
    const store = createGameBites({
      storage,
      shelf: {
        ...memoryShelf(),
        ids: () => Promise.reject(new Error("the shelf won't be read")),
      },
      ...clock.ports,
      onVisibility: (listener): (() => void) => {
        listener(true)
        return () => undefined
      },
    })
    const said: Array<string> = []
    const stop = addFailureSink(({ port }) => said.push(port))
    await clock.advance(0)
    stop()
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    // The failed recovery is said to the log all the same.
    expect(said).toContain("game bites recover")
  })

  it("wakes again for the next hold though a reader threw at the last (GWB25)", async () => {
    const clock = world()
    const storage = memoryStorage()
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["1"]))
    await store.keep(bite("b2", T0 + 9_000), new Blob(["2"]))
    // Storage won't note them, so no write sets the next wake: the wake does.
    storage.refuse = true
    let heard = 0
    store.subscribe(() => {
      heard += 1
      if (heard === 1) throw new Error("a reader")
    })
    const said: Array<string> = []
    const stop = addFailureSink(({ port }) => said.push(port))
    await clock.advance(5_000)
    await clock.advance(4_000)
    stop()
    expect(heard).toBe(2)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1", "b2"])
    // The reader's throw is said to the log, never to the store's work.
    expect(said).toContain("game bites readers")
  })

  it("says a wake that failed to the log, and is set again (GWB25)", async () => {
    const clock = world()
    let broken = false
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf(),
      ...clock.ports,
      now: (): number => {
        if (!broken) return clock.ports.now()
        broken = false
        throw new Error("the clock")
      },
    })
    await store.keep(bite("b1"), new Blob(["1"]))
    await store.keep(bite("b2", T0 + 9_000), new Blob(["2"]))
    const said: Array<string> = []
    const stop = addFailureSink(({ port }) => said.push(port))
    broken = true
    await clock.advance(5_000)
    await clock.advance(4_000)
    stop()
    expect(said).toEqual(["game bites wake"])
    expect(store.ready().map(({ id }) => id)).toEqual(["b1", "b2"])
  })

  it("sets no wake for a bite on its way, however far back the clock goes (GWB25)", async () => {
    const storage = memoryStorage()
    storage.map.set(
      "some-ui:game-bites",
      JSON.stringify([{ ...bite("b1"), wentAt: T0 + 5_000 }])
    )
    const clock = fakeClock(T0 - 30 * 24 * 60 * 60 * 1000)
    createGameBites({
      storage,
      shelf: memoryShelf(),
      now: clock.now,
      after: clock.after,
      onVisibility: (): (() => void) => () => undefined,
    })
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
    expect(clock.nextAt()).toBeNull()
  })

  it("waits for a hold a clock set far back puts weeks away in steps a timer can take (GWB25)", async () => {
    const storage = memoryStorage()
    storage.map.set("some-ui:game-bites", JSON.stringify([bite("b1")]))
    const start = T0 - 30 * 24 * 60 * 60 * 1000
    const clock = fakeClock(start)
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      now: clock.now,
      after: clock.after,
      onVisibility: (): (() => void) => () => undefined,
    })
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    }
    await settle()
    // The longest a timer waits; a longer one fires at once.
    expect(clock.nextAt()).toBe(start + 2 ** 31 - 1)
    // That wake comes before the hold runs out: it notes nothing, and waits again.
    clock.next()
    await settle()
    expect(store.ready()).toEqual([])
    expect(clock.nextAt()).toBe(T0 + 5_000)
    clock.next()
    await settle()
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    expect(clock.nextAt()).toBeNull()
  })

  it("sends a bite whose hold ran out though storage won't note it, and notes it at the next write (GWB25)", async () => {
    const clock = world()
    const storage = memoryStorage()
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    storage.refuse = true
    let heard = 0
    store.subscribe(() => (heard += 1))
    const said: Array<string> = []
    const stop = addFailureSink(({ port }) => said.push(port))
    await clock.advance(5_000)
    stop()
    // Noted here, so it goes, and the readers (the voice lane's copy) told;
    // the clock going back can't take it back.
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    expect(heard).toBeGreaterThan(0)
    expect(said).toContain("game bites (on its way)")
    await clock.advance(-60_000)
    await expect(store.undo("b1")).resolves.toBe("on-its-way")
    // Storage has room again: the next write keeps the note.
    storage.refuse = false
    await store.keep(bite("b2", T0 + 120_000), new Blob(["y"]))
    expect(
      JSON.parse(storage.map.get("some-ui:game-bites") ?? "[]")
    ).toMatchObject([{ id: "b1", wentAt: T0 + 5_000 }, { id: "b2" }])
  })

  it("sends a bite whose hold ran out from a record it can't write, and from a launch while the page is hidden (GWB25)", async () => {
    // A record with an entry it can't read, and no room to copy it aside.
    const storage = memoryStorage()
    storage.map.set(
      "some-ui:game-bites",
      JSON.stringify([bite("b1"), { id: "newer" }])
    )
    storage.refuse = true
    const clock = world(T0 + 10_000)
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await clock.advance(0)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
    // Opened while hidden: the launch notes it, with no page coming back.
    const quiet = memoryStorage()
    quiet.map.set("some-ui:game-bites", JSON.stringify([bite("b1")]))
    const hidden = world(T0 + 10_000)
    const opened = createGameBites({
      storage: quiet,
      shelf: memoryShelf(),
      ...hidden.ports,
      onVisibility: (listener): (() => void) => {
        listener(true)
        return () => undefined
      },
    })
    await hidden.advance(0)
    expect(opened.ready().map(({ id }) => id)).toEqual(["b1"])
  })

  it("wakes its listeners when the page comes back after a hold ran out in the background (#3733)", async () => {
    const clock = world()
    const store = createGameBites({
      storage: memoryStorage(),
      shelf: memoryShelf(),
      ...clock.ports,
    })
    await store.keep(bite("b1"), new Blob(["x"]))
    let heard = 0
    store.subscribe(() => (heard += 1))
    // A WebView in the background runs no timers.
    await clock.advance(6_000, false)
    expect(heard).toBe(0)
    await clock.show()
    expect(heard).toBe(1)
    expect(store.ready().map(({ id }) => id)).toEqual(["b1"])
  })

  it("moves an unreadable record aside rather than writing over it", () => {
    const storage = memoryStorage()
    storage.map.set("some-ui:game-bites", "[{broken")
    const store = createGameBites({
      storage,
      shelf: memoryShelf(),
      ...world().ports,
    })
    expect(store.getSnapshot()).toEqual([])
    expect(
      [...storage.map.keys()].some((key) =>
        key.startsWith("some-ui:game-bites.unreadable.")
      )
    ).toBe(true)
  })

  it("deletes no audio a record might name, however the record opened (A2)", async () => {
    const opens: Array<[string, () => KeyedStorage | null]> = [
      ["empty", (): KeyedStorage => memoryStorage()],
      [
        "moved",
        (): KeyedStorage => {
          const storage = memoryStorage()
          storage.map.set("some-ui:game-bites", "[{broken")
          return storage
        },
      ],
      [
        "unreadable",
        (): KeyedStorage => ({
          getItem: (): string => {
            throw new Error("blocked")
          },
          setItem: (): void => undefined,
          removeItem: (): void => undefined,
        }),
      ],
      ["no storage", (): null => null],
    ]
    for (const [how, storage] of opens) {
      const shelf = memoryShelf()
      await shelf.put("b1", new Blob(["said"]))
      const store = createGameBites({
        storage: storage(),
        shelf,
        ...world().ports,
      })
      await store.release("b9").catch(() => undefined)
      expect(await shelf.ids(), how).toEqual(["b1"])
    }
  })

  it("adds a bite whose audio was written when the app stopped before its record (A3)", async () => {
    const storage = memoryStorage()
    const shelf = memoryShelf()
    storage.map.set("some-ui:game-bites.keeping", JSON.stringify([bite("b1")]))
    await shelf.put("b1", new Blob(["said"]))
    await shelf.put("named-by-nothing", new Blob(["kept anyway"]))
    const store = createGameBites({ storage, shelf, ...world().ports })
    await store.release("b1")
    expect(store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    expect(await shelf.ids()).toEqual(["b1", "named-by-nothing"])
    expect(storage.map.get("some-ui:game-bites.keeping")).toBe("[]")
  })
})
