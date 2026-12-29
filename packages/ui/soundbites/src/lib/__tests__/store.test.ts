import { indexedDbSoundbiteStore } from "@soundbites/lib/store"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
})

/** An `indexedDB` whose every open fails, counting the attempts. */
function failingIndexedDb(): { open: ReturnType<typeof vi.fn> } {
  const open = vi.fn(() => {
    const request: {
      error: DOMException
      onerror: (() => void) | null
      onsuccess: (() => void) | null
      onupgradeneeded: (() => void) | null
    } = {
      error: new DOMException("blocked", "UnknownError"),
      onerror: null,
      onsuccess: null,
      onupgradeneeded: null,
    }
    queueMicrotask(() => request.onerror?.())
    return request
  })
  return { open }
}

/** A request that answers `result` once its handlers are set. */
function asked<T>(result: T): { result: T; onsuccess: (() => void) | null } {
  const request: ReturnType<typeof asked<T>> = { result, onsuccess: null }
  queueMicrotask(() => request.onsuccess?.())
  return request
}

type Stores = Readonly<Record<"meta" | "audio", Map<string, unknown>>>

/** A database over `stores` in memory, its transactions done a task later. */
function databaseOver(stores: Stores): object {
  return {
    transaction: (): object => {
      const tx: { oncomplete: (() => void) | null; objectStore: unknown } = {
        oncomplete: null,
        objectStore: (name: keyof Stores) => ({
          getAll: () => asked([...stores[name].values()]),
          get: (id: string) => asked(stores[name].get(id)),
          put: (row: { id: string }) => stores[name].set(row.id, row),
          delete: (id: string) => stores[name].delete(id),
        }),
      }
      setTimeout(() => tx.oncomplete?.())
      return tx
    },
  }
}

describe("indexedDbSoundbiteStore", () => {
  it("tries the database afresh after an open that failed", async () => {
    const indexedDb = failingIndexedDb()
    vi.stubGlobal("indexedDB", indexedDb)
    const store = indexedDbSoundbiteStore()

    await expect(store.list()).rejects.toThrow("blocked")
    await expect(store.list()).rejects.toThrow("blocked")

    expect(indexedDb.open).toHaveBeenCalledTimes(2)
  })

  it("DHG1: lets go of one home deleted for good whose row it can't read, marked so for a build that can (#4422)", async () => {
    const stores: Stores = {
      // As a later build might write it.
      meta: new Map([["b1", { id: "b1", recordedAt: 1_798_000_000 }]]),
      audio: new Map([["b1", new Blob(["said"])]]),
    }
    vi.stubGlobal("indexedDB", { open: () => asked(databaseOver(stores)) })
    const store = indexedDbSoundbiteStore()
    expect(await store.list()).toEqual([])
    const at = "2026-12-28T10:00:00.000Z"
    await store.letGoDeleted(["b1", "unknown"], at)
    expect(stores.audio.size).toBe(0)
    expect([...stores.meta]).toEqual([
      ["b1", { id: "b1", recordedAt: 1_798_000_000, deletedAt: at }],
    ])
  })
})
