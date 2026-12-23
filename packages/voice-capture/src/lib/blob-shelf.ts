/**
 * Audio kept on the phone by id, in its own IndexedDB database, refusing a
 * write that would take it past `maxBytes` in the same transaction as the
 * write, or past the device's room (`./room`). What the audio belongs to,
 * and whether it may be kept at all, is the caller's: the shelf only holds
 * the bytes.
 */
import { bytesBesides, bytesOf, connection, done, result } from "./idb"
import { withRoom } from "./room"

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

export class ShelfFullError extends Error {
  constructor() {
    super("the shelf is at its storage cap")
    this.name = "ShelfFullError"
  }
}

const STORE = "blobs"

export function blobShelf({
  dbName,
  maxBytes,
}: {
  dbName: string
  maxBytes: number
}): BlobShelf {
  const connect = connection(dbName, 1, (db) => {
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
  })

  return {
    async put(id, blob): Promise<void> {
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

    async remove(ids): Promise<void> {
      if (ids.length === 0) return
      const tx = (await connect()).transaction(STORE, "readwrite")
      for (const id of ids) tx.objectStore(STORE).delete(id)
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
 * A shelf opened at its first use, once per page load, beside the ids whose
 * audio is still being written: not yet named by the list that keeps them,
 * so what looks for a take without audio must pass them over.
 */
export function savingShelf(options: { dbName: string; maxBytes: number }): {
  shelf: () => BlobShelf
  saving: (id: string, inFlight: boolean) => void
  isSaving: (id: string) => boolean
} {
  let shelf: BlobShelf | null = null
  return savingOver(() => (shelf ??= blobShelf(options)))
}

/**
 * `savingShelf` over the shelf `shelf` gives: what is being written is
 * tracked beside it. The kit's testing entry gives one in memory
 * (`memorySaving`), so a test runs this same tracker.
 */
export function savingOver(
  shelf: () => BlobShelf
): ReturnType<typeof savingShelf> {
  const inFlight = new Set<string>()
  return {
    shelf,
    saving: (id, writing): void => {
      if (writing) inFlight.add(id)
      else inFlight.delete(id)
    },
    isSaving: (id) => inFlight.has(id),
  }
}
