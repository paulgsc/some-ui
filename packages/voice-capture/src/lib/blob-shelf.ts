/**
 * Audio kept on the phone by id, in its own IndexedDB database, refusing a
 * write that would take it past `maxBytes` in the same transaction as the
 * write, or past the device's room (`./room`). What the audio belongs to,
 * and whether it may be kept at all, is the caller's: the shelf only holds
 * the bytes, and beside them, until the caller has listed it, what its list
 * is to say of it (KS1, `./take-shelf`).
 */
import { bytesBesides, bytesOf, connection, done, result } from "./idb"
import { withRoom } from "./room"

/** What a blob's list is to say of it, as it was put. */
type Unlisted = { readonly id: string; readonly entry: unknown }

export type BlobShelf = {
  /**
   * Rejects with `ShelfFullError`, keeping nothing, past `maxBytes` or the
   * device's room.
   */
  put: (id: string, blob: Blob) => Promise<void>
  get: (id: string) => Promise<Blob | null>
  remove: (ids: ReadonlyArray<string>) => Promise<void>
  /** Every id with a blob kept. */
  ids: () => Promise<Array<string>>
}

/** A shelf whose blobs' entries wait beside them until they are listed (KS1). */
export type TakeShelf = Omit<BlobShelf, "put"> & {
  /**
   * `BlobShelf.put`, with `entry`, what the blob's list is to say of it,
   * kept in the same write until `listed` or `remove`.
   */
  put: (id: string, blob: Blob, entry?: object) => Promise<void>
  /** Rewrites the entry beside a blob; nothing where there is none. */
  note: (id: string, entry: object) => Promise<void>
  /** Keeps an entry with no blob under `id`, until `listed` or `remove`. */
  mark: (id: string, entry: object) => Promise<void>
  /** Removes these blobs, and keeps `entries` in their place, in one write. */
  leave: (
    ids: ReadonlyArray<string>,
    entries: ReadonlyArray<{ readonly id: string; readonly entry: object }>
  ) => Promise<void>
  /** Each entry kept beside its blob and not yet `listed`. */
  unlisted: () => Promise<ReadonlyArray<Unlisted>>
  /** These blobs' list names them now: their entries here go. */
  listed: (ids: ReadonlyArray<string>) => Promise<void>
}

export class ShelfFullError extends Error {
  constructor() {
    super("the shelf is at its storage cap")
    this.name = "ShelfFullError"
  }
}

const STORE = "blobs"

/**
 * An entry's key, in the blobs' own store: a list, where every blob's is a
 * string, so a build from before entries reads the store as it always has.
 */
const ENTRY = "entry"
const entryKey = (id: string): [string, string] => [ENTRY, id]
const EVERY_ENTRY = (): IDBKeyRange =>
  IDBKeyRange.bound([ENTRY], [ENTRY, []], false, true)

export function blobShelf({
  dbName,
  maxBytes,
}: {
  dbName: string
  maxBytes: number
}): TakeShelf {
  const connect = connection(dbName, 1, (db) => {
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
  })

  const leave: TakeShelf["leave"] = async (ids, entries) => {
    if (ids.length === 0 && entries.length === 0) return
    const tx = (await connect()).transaction(STORE, "readwrite")
    try {
      for (const id of ids) {
        tx.objectStore(STORE).delete(id)
        tx.objectStore(STORE).delete(entryKey(id))
      }
      for (const { id, entry } of entries)
        tx.objectStore(STORE).put(entry, entryKey(id))
    } catch (error) {
      // Else what was asked before the throw would still be written.
      tx.abort()
      throw error
    }
    await done(tx)
  }

  return {
    async put(id, blob, entry): Promise<void> {
      const freed = await bytesOf(await connect(), STORE, [id])
      await withRoom(
        blob.size - freed,
        async (claim): Promise<void> => {
          const tx = (await connect()).transaction(STORE, "readwrite")
          const blobs = tx.objectStore(STORE)
          const replaced: unknown = await result(blobs.get(id))
          const frees = replaced instanceof Blob ? replaced.size : 0
          if (
            blob.size - frees > claim ||
            // An uncapped shelf reads no other blob: only the room bounds it.
            (Number.isFinite(maxBytes) &&
              (await bytesBesides(blobs, id)) + blob.size > maxBytes)
          ) {
            tx.abort()
            throw new ShelfFullError()
          }
          blobs.put(blob, id)
          if (entry !== undefined) blobs.put(entry, entryKey(id))
          await done(tx)
        },
        () => new ShelfFullError()
      )
    },

    async get(id): Promise<Blob | null> {
      const tx = (await connect()).transaction(STORE, "readonly")
      const blob: unknown = await result(tx.objectStore(STORE).get(id))
      return blob instanceof Blob ? blob : null
    },

    remove: (ids) => leave(ids, []),
    leave,

    async note(id, entry): Promise<void> {
      const tx = (await connect()).transaction(STORE, "readwrite")
      const blobs = tx.objectStore(STORE)
      const there = await result(blobs.count(entryKey(id)))
      if (there > 0) blobs.put(entry, entryKey(id))
      await done(tx)
    },

    async mark(id, entry): Promise<void> {
      const tx = (await connect()).transaction(STORE, "readwrite")
      tx.objectStore(STORE).put(entry, entryKey(id))
      await done(tx)
    },

    async unlisted(): Promise<ReadonlyArray<Unlisted>> {
      const blobs = (await connect())
        .transaction(STORE, "readonly")
        .objectStore(STORE)
      const [keys, entries]: [Array<IDBValidKey>, Array<unknown>] =
        await Promise.all([
          result(blobs.getAllKeys(EVERY_ENTRY())),
          result(blobs.getAll(EVERY_ENTRY())),
        ])
      return keys.flatMap((key, at) => {
        const id: unknown = Array.isArray(key) ? key[1] : null
        return typeof id === "string" ? [{ id, entry: entries[at] }] : []
      })
    },

    async listed(ids): Promise<void> {
      if (ids.length === 0) return
      const tx = (await connect()).transaction(STORE, "readwrite")
      for (const id of ids) tx.objectStore(STORE).delete(entryKey(id))
      await done(tx)
    },

    async ids(): Promise<Array<string>> {
      const tx = (await connect()).transaction(STORE, "readonly")
      const keys = await result(tx.objectStore(STORE).getAllKeys())
      return keys.filter((key): key is string => typeof key === "string")
    },
  }
}

/**
 * A shelf opened at its first use, once per page load, beside the ids this
 * page load wrote: their list may not be saved with them yet, so a start
 * reading the shelf passes them over (KS1).
 */
export function savingShelf(options: { dbName: string; maxBytes: number }): {
  shelf: () => TakeShelf
  /** Marks `id` as one this page load is writing. */
  saving: (id: string) => void
  /** Whether this page load wrote the id's audio, or is writing it. */
  isFresh: (id: string) => boolean
} {
  let shelf: TakeShelf | null = null
  return savingOver(() => (shelf ??= blobShelf(options)))
}

/**
 * `savingShelf` over the shelf `shelf` gives: what this page load wrote
 * is tracked beside it. The kit's testing entry gives one in memory
 * (`memorySaving`), so a test runs this same tracker.
 */
export function savingOver(
  shelf: () => TakeShelf
): ReturnType<typeof savingShelf> {
  const fresh = new Set<string>()
  return {
    shelf,
    saving: (id): void => void fresh.add(id),
    isFresh: (id) => fresh.has(id),
  }
}
