/**
 * GWB30 (#4250) in the store itself (`../runtime`): what a held bite's hold
 * running out does while something else is changing it, which bites home's
 * word lets go, and what leaves the shelf with them. The lane's own run over
 * it is `lib/home-link/__tests__/voice-held-bites.test.ts`.
 */
import { Blob as NodeBlob } from "node:buffer"
import { fakeClock } from "@/test-support/fake-clock"
import type { KeptBite } from "@some-ui/game-week"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { expect, it, vi } from "vitest"

import type { GameBites } from "@/lib/game-bites/runtime"
import { createGameBites, RETRY_MS } from "@/lib/game-bites/runtime"

vi.stubGlobal("Blob", NodeBlob)

const T0 = Date.UTC(2026, 11, 23, 17)
const HOLD_MS = 5_000
const RECORD = "some-ui:game-bites"
const NOTES = "some-ui:game-bites.keeping"

const bite = (id: string, holdUntil = T0 + HOLD_MS): KeptBite => ({
  id,
  gameId: "401772981",
  at: new Date(T0).toISOString(),
  contentType: "audio/webm",
  durationMs: 4_000,
  fields: { how: "said-first" },
  holdUntil,
})
const settle = async (): Promise<void> => {
  for (let tick = 0; tick < 100; tick++) await Promise.resolve()
}

/** A device whose storage or shelf refuses, and whose shelf can be held up. */
function device(): {
  readonly storage: ReturnType<typeof memoryStorage>
  readonly shelf: Map<string, Blob>
  /** What storage refuses: nothing, the bites' record alone, or everything. */
  refuses: "nothing" | "record" | "all"
  shelfFull: boolean
  /** Holds each write to the shelf until the returned release. */
  readonly holdUp: () => () => void
  /** Holds up each removal from the shelf until the returned call, then refuses it. */
  readonly refuseRemovals: () => () => void
  readonly open: (at?: number) => {
    store: GameBites
    clock: ReturnType<typeof fakeClock>
  }
} {
  const storage = memoryStorage()
  const shelf = new Map<string, Blob>()
  const onShelf = memoryShelf({ audio: shelf })
  let gate = Promise.resolve()
  let removal: Promise<void> | null = null
  const phone: ReturnType<typeof device> = {
    storage,
    shelf,
    refuses: "nothing",
    shelfFull: false,
    holdUp: () => {
      let release = (): void => undefined
      gate = new Promise((resolve) => {
        release = resolve
      })
      return () => release()
    },
    refuseRemovals: () => {
      let refuse = (): void => undefined
      removal = new Promise((_resolve, reject) => {
        refuse = (): void => reject(new Error("the shelf is closed"))
      })
      return () => {
        refuse()
        removal = null
      }
    },
    open: (at = T0) => {
      const clock = fakeClock(at)
      const store = createGameBites({
        storage: {
          getItem: (key) => storage.getItem(key),
          setItem: (key, value): void => {
            if (
              phone.refuses === "all" ||
              (phone.refuses === "record" && key === RECORD)
            )
              throw new DOMException("full", "QuotaExceededError")
            storage.setItem(key, value)
          },
          removeItem: (key): void => {
            storage.removeItem(key)
          },
        },
        shelf: {
          ...onShelf,
          put: async (...put): Promise<void> => {
            await gate
            if (phone.shelfFull) throw new ShelfFullError()
            await onShelf.put(...put)
          },
          mark: async (...mark): Promise<void> => {
            await gate
            await onShelf.mark(...mark)
          },
          remove: async (ids): Promise<void> => {
            await removal
            await onShelf.remove(ids)
          },
        },
        now: clock.now,
        after: clock.after,
        onVisibility: () => (): void => undefined,
      })
      return { store, clock }
    },
  }
  return phone
}

it("goes with the answer said just before its Undo closed, though it closed as the shelf wrote it", async () => {
  const phone = device()
  phone.refuses = "all"
  const { store, clock } = phone.open()
  await store.keep(bite("b1"), new Blob(["a"]))
  clock.pass(HOLD_MS - 10)
  const release = phone.holdUp()
  const amended = store.amend("b1", { how: "picked" }, T0 + HOLD_MS + 5)
  await settle()
  clock.pass(20)
  expect(store.ready()).toEqual([])
  release()
  expect(await amended).toBe("noted")
  expect(store.ready()).toMatchObject([{ id: "b1", fields: { how: "picked" } }])
})

it("stays on its way, and leaves on home's word, though its hold ran out in a try storage then refused", async () => {
  const phone = device()
  phone.refuses = "record"
  const { store, clock } = phone.open()
  await store.keep(bite("b1", T0 + RETRY_MS + 50), new Blob(["a"]))
  const release = phone.holdUp()
  clock.pass(RETRY_MS)
  await settle()
  clock.pass(60)
  expect(store.ready()).toHaveLength(1)
  release()
  await settle()
  expect(store.ready()).toHaveLength(1)
  await store.letGo(new Set(["b1"]))
  expect([store.parked(), store.unkept()]).toEqual([0, 0])
  expect(store.ready()).toEqual([])
})

it.each(["record", "nothing"] as const)(
  "stays on its way though the clock goes back during a try that ends with storage refusing %s",
  async (refuses) => {
    const phone = device()
    phone.refuses = "record"
    const { store, clock } = phone.open()
    await store.keep(bite("b1", T0 + RETRY_MS + 50), new Blob(["a"]))
    const release = phone.holdUp()
    clock.pass(RETRY_MS)
    await settle()
    clock.pass(60)
    clock.pass(-RETRY_MS)
    phone.refuses = refuses
    release()
    await settle()
    expect(store.ready()).toHaveLength(1)
    expect(await store.undo("b1")).toBe("on-its-way")
  }
)

it("wakes for one put back by an Undo the shelf refused", async () => {
  const phone = device()
  phone.refuses = "all"
  const { store, clock } = phone.open()
  await store.keep(bite("b1", T0 + 2 * HOLD_MS), new Blob(["a"]))
  await store.keep(bite("b2"), new Blob(["b"]))
  const release = phone.refuseRemovals()
  const undone = store.undo("b1").catch(() => "refused")
  await settle()
  clock.pass(HOLD_MS)
  release()
  expect(await undone).toBe("refused")
  clock.pass(HOLD_MS)
  expect(
    store
      .ready()
      .map(({ id }) => id)
      .sort()
  ).toEqual(["b1", "b2"])
})

it("keeps another on its way when an Undo the shelf refused is put back, whatever the clock does", async () => {
  const phone = device()
  phone.refuses = "all"
  const { store, clock } = phone.open()
  await store.keep(bite("b1", T0 + 4 * HOLD_MS), new Blob(["a"]))
  await store.keep(bite("b2"), new Blob(["b"]))
  const release = phone.refuseRemovals()
  const undone = store.undo("b1").catch(() => "refused")
  await settle()
  clock.pass(HOLD_MS)
  expect(store.ready().map(({ id }) => id)).toEqual(["b2"])
  clock.pass(-2 * HOLD_MS)
  release()
  expect(await undone).toBe("refused")
  expect(store.ready().map(({ id }) => id)).toEqual(["b2"])
  expect(await store.undo("b2")).toBe("on-its-way")
  // The one put back is as it was: held, its Undo still open.
  expect(store.parked()).toBe(2)
  expect(await store.undo("b1")).toBe("undone")
})

it("wakes at the hold of one found saved at launch, with nothing said of it since", async () => {
  const phone = device()
  phone.refuses = "all"
  await phone.open().store.keep(bite("b1"), new Blob(["a"]))
  const { store, clock } = phone.open()
  await settle()
  clock.pass(HOLD_MS)
  expect(store.ready()).toHaveLength(1)
})

it("is offered at once when its Undo was over before the phone refused it", async () => {
  const phone = device()
  phone.refuses = "all"
  phone.shelfFull = true
  const { store } = phone.open()
  await store.keep(bite("b1", T0 - 1), new Blob(["a"])).catch(() => undefined)
  expect(store.ready()).toHaveLength(1)
})

it("never lets go one whose Undo is open, whatever home is said to hold", async () => {
  const phone = device()
  phone.refuses = "all"
  const { store } = phone.open()
  await store.keep(bite("b1"), new Blob(["a"]))
  await store.letGo(new Set(["b1"]))
  expect(store.parked()).toBe(1)
  expect(await store.audio("b1")).not.toBeNull()
})

it("wakes at the hold of one found saved at launch, or given longer", async () => {
  const phone = device()
  phone.refuses = "all"
  await phone.open().store.keep(bite("b1"), new Blob(["a"]))
  const { store, clock } = phone.open()
  await settle()
  await store.amend("b1", { how: "picked" }, T0 + 2 * HOLD_MS)
  clock.pass(HOLD_MS + 1)
  expect(store.ready()).toEqual([])
  clock.pass(HOLD_MS)
  expect(store.ready()).toHaveLength(1)
})

it("leaves another build's saved copy on the shelf when home holds the bite", async () => {
  const phone = device()
  phone.storage.setItem(NOTES, JSON.stringify([bite("b1")]))
  phone.shelf.set("b1", new Blob(["a"]))
  phone.shelf.set("parked:b1", new Blob(['{"id":"b1","newer":true}']))
  const { store, clock } = phone.open()
  await settle()
  clock.pass(HOLD_MS)
  await store.letGo(new Set(["b1"]))
  expect([...phone.shelf.keys()]).toEqual(["parked:b1"])
})
