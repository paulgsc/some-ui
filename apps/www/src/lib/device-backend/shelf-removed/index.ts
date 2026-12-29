/**
 * What the owner removed from Korean's shelf by hand and home hasn't answered
 * for yet, in the phone's database (SHF1, #4522): written in the transaction
 * that deletes the item, so an app killed right after knows both or neither.
 * The page's storage has the same for the screens to read
 * (`lib/home-link/shelf-removals`), and is put right from this as the app
 * starts, since a kill can put it back as it was a moment before.
 */
import type { SqlDriver } from "@/lib/device-backend/sql"
import { one, text, textOrNull } from "@/lib/device-backend/sql"

/** One removal waiting for home. */
export type RemovedItem = {
  /** The pairing it was removed under: another home is never told. */
  readonly pairing: string
  readonly key: string
  /** The bytes removed. */
  readonly contentHash: string
  /** When home's copy that showed had been kept there; null where none did. */
  readonly seenAt: string | null
}

/** The row that says what an older build noted in the page's storage alone is here too. */
const TAKEN_OVER = ["", "", ""] as const

const INSERT = `INSERT OR REPLACE INTO device_shelf_removed
  (pairing, key, content_hash, seen_at) VALUES (?, ?, ?, ?)`

const insert = (
  db: SqlDriver,
  { pairing, key, contentHash, seenAt }: RemovedItem
): Promise<{ changes: number }> =>
  db.run(INSERT, [pairing, key, contentHash, seenAt])

/**
 * Notes `item` in its caller's transaction, and forgets those of all but the
 * last `pairings` written to (`PAIRINGS_KEPT`, `lib/home-link/shelf-removals`).
 */
export async function noteItemRemoved(
  db: SqlDriver,
  item: RemovedItem,
  pairings: number
): Promise<void> {
  await insert(db, item)
  await db.run(
    `DELETE FROM device_shelf_removed WHERE pairing <> '' AND pairing NOT IN (
       SELECT pairing FROM device_shelf_removed WHERE pairing <> ''
       GROUP BY pairing ORDER BY MAX(rowid) DESC LIMIT ?
     )`,
    [pairings]
  )
}

/** Every one waiting, the last written last; null until an older build's are taken over. */
export async function itemsRemoved(
  db: SqlDriver
): Promise<ReadonlyArray<RemovedItem> | null> {
  const rows = await db.all(
    "SELECT pairing, key, content_hash, seen_at FROM device_shelf_removed ORDER BY rowid"
  )
  if (!rows.some((row) => text(row, "pairing") === "")) return null
  return rows.flatMap((row): Array<RemovedItem> => {
    const pairing = text(row, "pairing")
    return pairing === ""
      ? []
      : [
          {
            pairing,
            key: text(row, "key"),
            contentHash: text(row, "content_hash"),
            seenAt: textOrNull(row, "seen_at"),
          },
        ]
  })
}

/** Takes over, once, what an older build noted in the page's storage alone. */
export async function takeOverRemoved(
  db: SqlDriver,
  items: ReadonlyArray<RemovedItem>
): Promise<void> {
  await db.transaction(async () => {
    await db.run(INSERT, [...TAKEN_OVER, null])
    for (const item of items) await insert(db, item)
  })
}

/** What to do of a removal as home is about to be asked for its copy. */
export type Asking =
  | "ask"
  /** Another copy was asked for before and no answer came: this is a keep since. */
  | "kept-since"
  /** It isn't here: not made yet, or not to be. */
  | "not-made"

/** Notes that home is about to be asked to remove its copy kept at `savedAt`, and says whether to. */
export async function askingFor(
  db: SqlDriver,
  { pairing, key, contentHash }: Omit<RemovedItem, "seenAt">,
  savedAt: string
): Promise<Asking> {
  const at = [pairing, key, contentHash]
  const IS_IT = "WHERE pairing = ? AND key = ? AND content_hash = ?"
  return db.transaction(async () => {
    const row = await one(
      db,
      `SELECT asked_at FROM device_shelf_removed ${IS_IT}`,
      at
    )
    if (row === null) return "not-made"
    const asked = textOrNull(row, "asked_at")
    if (asked !== null) return asked === savedAt ? "ask" : "kept-since"
    await db.run(`UPDATE device_shelf_removed SET asked_at = ? ${IS_IT}`, [
      savedAt,
      ...at,
    ])
    return "ask"
  })
}

/** Forgets these: home has answered for them, or they are kept again. */
export async function forgetItemsRemoved(
  db: SqlDriver,
  pairing: string,
  key: string,
  hashes: ReadonlyArray<string>
): Promise<void> {
  await db.transaction(async () => {
    for (const hash of hashes)
      await db.run(
        "DELETE FROM device_shelf_removed WHERE pairing = ? AND key = ? AND content_hash = ?",
        [pairing, key, hash]
      )
  })
}
