/**
 * The soundbites the Soundbites page kept, before Speak took its place
 * (#4724), in the WebView's IndexedDB: six at most, and no new one. Each goes
 * home with what was noted beside it, its audio then leaves (LG1), and Takes
 * lists and plays it. The store can go once home holds every phone's.
 *
 * Not the device backend's SQLite: audio is the one thing that database
 * would hold as large opaque values for no query to read.
 */
import { isRecord } from "@some-ui/core-utils"
import { connection, done, result } from "@some-ui/voice-capture"

import { byNewest } from "./policy"
import type { Soundbite } from "./types"

export type SoundbiteStore = {
  /** Every kept soundbite, newest first. */
  list: () => Promise<Array<Soundbite>>
  audio: (id: string) => Promise<Blob | null>
  /**
   * Lets the audio of each soundbite `ids` names go, once home deleted its
   * recording for good (LA19, HEARD4), marking it deleted at `at` (ISO 8601)
   * in the same write: it stays listed.
   * One marked already keeps its first time. Rejects, changing nothing, if
   * the write fails.
   */
  letGoDeleted: (ids: ReadonlyArray<string>, at: string) => Promise<void>
  /**
   * Lets the audio of each soundbite `ids` names go, home holding it and its
   * record (LG1), marking it on home in the same write: it stays listed, and
   * plays from home. Nothing goes once that word no longer `stands`.
   * Rejects, changing nothing, if the write fails.
   */
  letGoOnHome: (
    ids: ReadonlyArray<string>,
    stands?: () => boolean
  ) => Promise<void>
  /**
   * Calls `listener` after each write commits, on this page, so a page
   * showing the list can re-read it. Returns an unsubscribe.
   */
  subscribe: (listener: () => void) => () => void
}

const DB_NAME = "some-ui.soundbites"
const DB_VERSION = 1
const META = "meta"
const AUDIO = "audio"

/**
 * Whether a stored row is a soundbite. Only this module writes `META`, so
 * this is a guard against an older shape, not against strangers.
 */
function isSoundbite(row: unknown): row is Soundbite {
  return (
    typeof row === "object" &&
    row !== null &&
    "id" in row &&
    typeof row.id === "string" &&
    "recordedAt" in row &&
    typeof row.recordedAt === "string"
  )
}

/** Every kept soundbite's metadata. */
async function allKept(meta: IDBObjectStore): Promise<Array<Soundbite>> {
  const rows: Array<unknown> = await result(meta.getAll())
  return rows.filter(isSoundbite)
}

/**
 * Asks once per database for persistent storage, so the WebView does not
 * evict recordings under storage pressure before anyone has listened to
 * them. Best effort: a refusal still leaves ordinary (evictable) storage.
 */
export function askToKeep(): void {
  if ("storage" in navigator)
    void navigator.storage.persist().catch(() => false)
}

/** The phone's store. Opened on first use and kept open. */
export function indexedDbSoundbiteStore(): SoundbiteStore {
  const listeners = new Set<() => void>()
  const changed = (): void => {
    for (const listener of listeners) listener()
  }
  const connect = connection(
    DB_NAME,
    DB_VERSION,
    (db) => {
      if (!db.objectStoreNames.contains(META))
        db.createObjectStore(META, { keyPath: "id" })
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO)
    },
    askToKeep
  )

  return {
    async list(): Promise<Array<Soundbite>> {
      const tx = (await connect()).transaction(META, "readonly")
      return byNewest(await allKept(tx.objectStore(META)))
    },

    async audio(id): Promise<Blob | null> {
      const tx = (await connect()).transaction(AUDIO, "readonly")
      const blob: unknown = await result(tx.objectStore(AUDIO).get(id))
      return blob instanceof Blob ? blob : null
    },

    async letGoDeleted(ids, at): Promise<void> {
      if (ids.length === 0) return
      const tx = (await connect()).transaction([META, AUDIO], "readwrite")
      const meta = tx.objectStore(META)
      const audios = tx.objectStore(AUDIO)
      for (const id of ids) {
        const row: unknown = await result(meta.get(id))
        // One this build can't read goes too, and says so to one that can
        // (#4422).
        if (isRecord(row) && row.deletedAt === undefined)
          meta.put({ ...row, deletedAt: at })
        audios.delete(id)
      }
      await done(tx)
      changed()
    },

    async letGoOnHome(ids, stands): Promise<void> {
      if (ids.length === 0) return
      const db = await connect()
      const named = (
        await allKept(db.transaction(META, "readonly").objectStore(META))
      ).filter((row) => ids.includes(row.id) && row.onHome !== true)
      if (named.length === 0 || stands?.() === false) return
      const tx = db.transaction([META, AUDIO], "readwrite")
      const meta = tx.objectStore(META)
      const audios = tx.objectStore(AUDIO)
      for (const { id } of named) {
        const row: unknown = await result(meta.get(id))
        if (!isSoundbite(row)) continue
        meta.put({ ...row, onHome: true })
        audios.delete(id)
      }
      await done(tx)
      changed()
    },

    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
  }
}
