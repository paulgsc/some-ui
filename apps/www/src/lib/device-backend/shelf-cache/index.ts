/**
 * Korean's shelf as home holds it, bodies included, so a kept lesson plays
 * away from home (HOME-STATE HS8, #4277; `lib/shelf-home` decides what is in
 * it). `learner_shelf` beside it keeps what home doesn't hold: an item is in
 * one or the other, and moves in one transaction, so there is never a moment
 * the phone holds it in neither.
 *
 * A cache: twenty items at most, as home's shelf is, within `CACHE_MAX_BYTES`,
 * and one the phone has no room for is left on home. Each is kept under the
 * pairing whose home listed it; what another pairing cached and this one's
 * home lacks waits here too while the phone's own twenty are full.
 */
import { createListeners } from "@some-ui/core-utils"

import { DEVICE_SUBJECT } from "@/lib/device-backend/common"
import { SHELF_CAP } from "@/lib/device-backend/handlers/shelf"
import type { DeviceContext } from "@/lib/device-backend/router"
import { noteItemRemoved } from "@/lib/device-backend/shelf-removed"
import type { SqlDriver, SqlRow } from "@/lib/device-backend/sql"
import { num, one, text } from "@/lib/device-backend/sql"
import { budgeted, OverBudgetError } from "@/lib/device-backend/storage"

/** The most the shelf can hold: twenty items of its body ceiling, 256 KiB. */
const CACHE_MAX_BYTES = 20 * 256 * 1024

const ACTIVITY = "topik"

/** One item, by what names it: its key, its bytes and when it was kept. */
type Item = {
  readonly key: string
  readonly contentHash: string
  readonly savedAt: string
}

const itemOf = (row: SqlRow): Item => ({
  key: text(row, "key"),
  contentHash: text(row, "content_hash"),
  savedAt: text(row, "saved_at"),
})

/** Every item cached, as `<activity>/<key>`. Reads only. */
export async function everyCached(
  db: SqlDriver
): Promise<ReadonlyArray<string>> {
  const rows = await db.all("SELECT key FROM device_shelf_copy ORDER BY key")
  return rows.map((row) => `${ACTIVITY}/${text(row, "key")}`)
}

const ownMoves = createListeners()

/** Hears the phone's own kept items change by one moving to the cache, or back from it. */
export const onOwnMoved = ownMoves.add

export type ShelfCache = {
  /** What it holds under `pairing`. */
  readonly items: (pairing: string) => Promise<ReadonlyArray<Item>>
  /**
   * Takes over what was cached under another pairing, once `pairing`'s home
   * has listed what it `holds`: what it does stays cached, under `pairing`;
   * what it doesn't goes back to the phone's own, to be sent, the newest
   * first. The phone's own holds twenty: what has no room there waits here,
   * and goes back at a later call, once there is some.
   */
  readonly adopt: (
    pairing: string,
    holds: (item: Item) => boolean
  ) => Promise<void>
  /** What waits here from another pairing. */
  readonly waiting: (pairing: string) => Promise<ReadonlyArray<Item>>
  readonly body: (pairing: string, key: string) => Promise<string | null>
  /** Moves this phone's own row of `item` here, home having answered that it holds it. */
  readonly take: (pairing: string, item: Item) => Promise<void>
  /** Keeps home's `item`, read as `body`; whether there was room. */
  readonly keep: (pairing: string, item: Item, body: string) => Promise<boolean>
  readonly drop: (pairing: string, key: string) => Promise<void>
  /**
   * Removes `item` for good, by hand: these very bytes under every pairing,
   * what is cached under its name, and this phone's own row of it where it
   * `isOwn`; noted for home to remove too (`shelf-removed`), all in one
   * transaction.
   */
  readonly remove: (
    pairing: string,
    item: Item,
    isOwn: boolean,
    pairings: number
  ) => Promise<void>
  /** Lets go of these very bytes under every pairing, the owner having removed them. */
  readonly forget: (key: string, contentHash: string) => Promise<void>
}

type Ran = ReturnType<SqlDriver["run"]>

const forgetBytes = (db: SqlDriver, key: string, contentHash: string): Ran =>
  db.run("DELETE FROM device_shelf_copy WHERE key = ? AND content_hash = ?", [
    key,
    contentHash,
  ])

const dropKey = (db: SqlDriver, pairing: string, key: string): Ran =>
  db.run("DELETE FROM device_shelf_copy WHERE pairing = ? AND key = ?", [
    pairing,
    key,
  ])

export function shelfCache(
  context: () => Promise<Pick<DeviceContext, "db" | "budget">>
): ShelfCache {
  const INTO = `INSERT OR REPLACE INTO device_shelf_copy
    (pairing, key, content_hash, saved_at, body)`
  return {
    items: async (pairing): Promise<ReadonlyArray<Item>> => {
      const { db } = await context()
      const rows = await db.all(
        "SELECT key, content_hash, saved_at FROM device_shelf_copy WHERE pairing = ? ORDER BY saved_at, key",
        [pairing]
      )
      return rows.map(itemOf)
    },
    adopt: async (pairing, holds): Promise<void> => {
      const { db } = await context()
      const others = await db.all(
        "SELECT pairing, key, content_hash, saved_at FROM device_shelf_copy WHERE pairing <> ? ORDER BY saved_at DESC, key",
        [pairing]
      )
      for (const row of others) {
        const item = itemOf(row)
        const at = [text(row, "pairing"), item.key]
        const isHeld = holds(item)
        const into = isHeld
          ? {
              sql: `${INTO} SELECT ?, key, content_hash, saved_at, body FROM device_shelf_copy WHERE pairing = ? AND key = ?`,
              params: [pairing, ...at],
            }
          : {
              // Never over what the phone keeps or has cached of that name
              // since, which is the newer keep: this one waits where it is.
              sql: `INSERT INTO learner_shelf (subject_id, activity_id, key, content_hash, saved_at, body)
                    SELECT ?, ?, key, content_hash, saved_at, body FROM device_shelf_copy
                    WHERE pairing = ? AND key = ?
                      AND NOT EXISTS (SELECT 1 FROM learner_shelf WHERE subject_id = ? AND activity_id = ? AND key = ?)
                      AND NOT EXISTS (SELECT 1 FROM device_shelf_copy WHERE pairing = ? AND key = ?)
                      AND (SELECT COUNT(*) FROM learner_shelf WHERE subject_id = ? AND activity_id = ?) < ?`,
              params: [
                DEVICE_SUBJECT,
                ACTIVITY,
                ...at,
                DEVICE_SUBJECT,
                ACTIVITY,
                item.key,
                pairing,
                item.key,
                DEVICE_SUBJECT,
                ACTIVITY,
                SHELF_CAP,
              ],
            }
        const isMoved = await db.transaction(async () => {
          const { changes } = await db.run(into.sql, into.params)
          if (changes > 0)
            await db.run(
              "DELETE FROM device_shelf_copy WHERE pairing = ? AND key = ?",
              at
            )
          return changes > 0
        })
        if (isMoved && !isHeld) ownMoves.notify()
      }
    },
    waiting: async (pairing): Promise<ReadonlyArray<Item>> => {
      const { db } = await context()
      const rows = await db.all(
        "SELECT key, content_hash, saved_at FROM device_shelf_copy WHERE pairing <> ?",
        [pairing]
      )
      return rows.map(itemOf)
    },
    body: async (pairing, key): Promise<string | null> => {
      const { db } = await context()
      const row = await one(
        db,
        "SELECT body FROM device_shelf_copy WHERE pairing = ? AND key = ?",
        [pairing, key]
      )
      return row === null ? null : text(row, "body")
    },
    take: async (pairing, item): Promise<void> => {
      const { db } = await context()
      const own = [
        DEVICE_SUBJECT,
        ACTIVITY,
        item.key,
        item.contentHash,
        item.savedAt,
      ]
      const IS_IT =
        "subject_id = ? AND activity_id = ? AND key = ? AND content_hash = ? AND saved_at = ?"
      const isMoved = await db.transaction(async () => {
        const { changes } = await db.run(
          `${INTO} SELECT ?, key, content_hash, saved_at, body FROM learner_shelf WHERE ${IS_IT}`,
          [pairing, ...own]
        )
        if (changes > 0)
          await db.run(`DELETE FROM learner_shelf WHERE ${IS_IT}`, own)
        return changes > 0
      })
      if (isMoved) ownMoves.notify()
    },
    keep: async (pairing, item, body): Promise<boolean> => {
      const { db, budget } = await context()
      try {
        await budgeted(db, budget, async () => {
          await db.run(`${INTO} VALUES (?, ?, ?, ?, ?)`, [
            pairing,
            item.key,
            item.contentHash,
            item.savedAt,
            body,
          ])
          const held = await one(
            db,
            "SELECT COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS bytes FROM device_shelf_copy WHERE pairing = ?",
            [pairing]
          )
          if (held !== null && num(held, "bytes") > CACHE_MAX_BYTES)
            throw new OverBudgetError()
        })
        return true
      } catch (error) {
        // No room is no loss: home holds it, and it is read from there.
        if (error instanceof OverBudgetError) return false
        throw error
      }
    },
    remove: async (pairing, item, isOwn, pairings): Promise<void> => {
      const { key, contentHash, savedAt } = item
      const { db } = await context()
      await db.transaction(async () => {
        const seenAt = isOwn ? null : savedAt
        await noteItemRemoved(
          db,
          { pairing, key, contentHash, seenAt },
          pairings
        )
        await forgetBytes(db, key, contentHash)
        // Home's was removed: a row of this phone's under its name is another
        // item, on no screen, and stays.
        if (isOwn)
          await db.run(
            "DELETE FROM learner_shelf WHERE subject_id = ? AND activity_id = ? AND key = ? AND content_hash = ?",
            [DEVICE_SUBJECT, ACTIVITY, key, contentHash]
          )
        await dropKey(db, pairing, key)
      })
      if (isOwn) ownMoves.notify()
    },
    forget: async (key, contentHash): Promise<void> => {
      const { db } = await context()
      await db.transaction(() => forgetBytes(db, key, contentHash))
    },
    drop: async (pairing, key): Promise<void> => {
      const { db } = await context()
      await db.transaction(() => dropKey(db, pairing, key))
    },
  }
}
