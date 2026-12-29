/**
 * Which of this phone's own finished study sessions left it: on their own once
 * home held them (`lib/study-sessions/leave`, SOL1, #4363), or let go by hand
 * (`letGo`; SLG1, `lib/home-link/let-go`): by this phone's id and
 * home's, when each was made and last moved here, and the home that has it.
 * Written in the transaction that removes the row, so there is never a moment
 * the phone knows a session by neither, wherever the app is closed. The
 * session itself shows from the phone's copy of home's (`lib/study-sessions/home`).
 */
import { DEVICE_SUBJECT } from "@/lib/device-backend/common"
import type { SqlDriver, SqlRow } from "@/lib/device-backend/sql"
import { num, one, text, textOrNull } from "@/lib/device-backend/sql"

/**
 * How many are remembered, the newest made: about 1 MB, some years of them.
 * One past them shows as another phone's would.
 */
const LEFT_KEPT = 5000

/** How many rows one statement names, each statement a call out of the page. */
const AT_ONCE = 500

/** The home a session left for: the pairing, and home's address and account where it named one (MP1). */
export type LeftFor = {
  readonly pairing: string
  readonly scope: string | null
}

export type LeftSession = LeftFor & {
  /** This phone's id for it, by which its reflections and stops name it. */
  readonly id: string
  /** Home's id for it, to read it by: the copy it left on, or the one home last listed it under; for one let go by hand, this phone's own until home lists it. */
  readonly homeId: string
  readonly createdAt: string
  /** When it finished: with `createdAt`, it is how home's copy is told (`lib/study-sessions/keys`). */
  readonly completedAt: string | null
  /** When it last moved here. */
  readonly updatedAt: string
  /** Whether that home had it when its list was last read. */
  readonly listed: boolean
  /** Whether its person let it go by hand, from its row or since: kept here, so an app killed right after knows it. */
  readonly letGo: boolean
}

export type Leaving = Pick<
  LeftSession,
  "id" | "homeId" | "createdAt" | "completedAt" | "updatedAt"
>

const leftOf = (row: SqlRow): LeftSession => ({
  id: text(row, "id"),
  homeId: text(row, "home_id"),
  createdAt: text(row, "created_at"),
  completedAt: textOrNull(row, "completed_at"),
  updatedAt: text(row, "updated_at"),
  pairing: text(row, "pairing"),
  scope: textOrNull(row, "scope"),
  listed: num(row, "listed") === 1,
  letGo: num(row, "let_go") === 1,
})

/** Every one that left, those let go by hand among them, the newest made first. */
export async function everyLeft(
  db: SqlDriver
): Promise<ReadonlyArray<LeftSession>> {
  const rows = await db.all(
    "SELECT id, home_id, created_at, completed_at, updated_at, pairing, scope, listed, let_go FROM device_session_left ORDER BY created_at DESC, id"
  )
  return rows.map(leftOf)
}

/** Forgets those past `LEFT_KEPT`, in its caller's transaction. */
export async function keepNewest(db: SqlDriver): Promise<void> {
  await db.run(
    `DELETE FROM device_session_left WHERE id NOT IN (
       SELECT id FROM device_session_left ORDER BY created_at DESC, id LIMIT ?
     )`,
    [LEFT_KEPT]
  )
}

/**
 * Notes `one`, whose row its caller deletes in the same transaction, as let go
 * by hand. It left for no home in particular: whichever has it, it stays off
 * the screens.
 */
export async function noteLetGoRow(
  db: SqlDriver,
  { id, createdAt, completedAt, updatedAt }: Omit<Leaving, "homeId">
): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO device_session_left
       (id, home_id, created_at, completed_at, updated_at, pairing, scope, listed, let_go)
     VALUES (?, ?, ?, ?, ?, '', NULL, 0, 1)`,
    [id, id, createdAt, completedAt, updatedAt]
  )
}

/** Marks `id`, which left, as let go by hand, in its caller's transaction. */
export const markLetGo = (
  db: SqlDriver,
  id: string
): Promise<{ changes: number }> =>
  db.run("UPDATE device_session_left SET let_go = 1 WHERE id = ?", [id])

/**
 * Removes each of `leaving` that is still exactly as it was, by `id` and
 * `updatedAt`, and that `may` still go, and notes that it left for `home`, all
 * in one transaction. `may` is asked in it, since it can wait behind another:
 * as each goes, and of them all again last, where a no puts every one back.
 * Returns the ids that went.
 */
export async function leaveUnchanged(
  db: SqlDriver,
  leaving: ReadonlyArray<Leaving>,
  { pairing, scope }: LeftFor,
  may: (id: string) => boolean
): Promise<ReadonlyArray<string>> {
  return db.transaction(async () => {
    const left: Array<string> = []
    for (const { id, homeId, createdAt, completedAt, updatedAt } of leaving) {
      if (!may(id)) continue
      const { changes } = await db.run(
        "DELETE FROM sessions WHERE subject_id = ? AND id = ? AND updated_at = ?",
        [DEVICE_SUBJECT, id, updatedAt]
      )
      if (changes === 0) continue
      await db.run(
        `INSERT OR REPLACE INTO device_session_left
           (id, home_id, created_at, completed_at, updated_at, pairing, scope, listed)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [id, homeId, createdAt, completedAt, updatedAt, pairing, scope]
      )
      left.push(id)
    }
    if (left.length > 0) await keepNewest(db)
    if (!left.every(may)) throw new Error("one may no longer leave")
    return left
  })
}

/** Whether `id` is one that left. */
export const hasLeft = async (db: SqlDriver, id: string): Promise<boolean> =>
  (await one(db, "SELECT id FROM device_session_left WHERE id = ?", [id])) !==
  null

/** Marks `id`, which left, as let go by hand; false where it hadn't left. */
export async function letGoLeft(db: SqlDriver, id: string): Promise<boolean> {
  const { changes } = await db.transaction(() => markLetGo(db, id))
  return changes > 0
}

/**
 * What `home`'s whole list moves of `left`, `homeIdOf` saying by what id it
 * has each, null for none: one it has is there by that, whatever pairing it left under; one that left for this
 * home, by its pairing or its address and account, and isn't listed is gone
 * from there.
 */
export const movedBy = (
  left: ReadonlyArray<LeftSession>,
  homeIdOf: (one: LeftSession) => string | null,
  home: LeftFor
): ReadonlyArray<LeftSession> =>
  left.flatMap((row): Array<LeftSession> => {
    const there = homeIdOf(row)
    const listed = there !== null
    const homeId = there ?? row.homeId
    const isThisHome =
      row.pairing === home.pairing ||
      (row.scope !== null && row.scope === home.scope)
    if (!listed && !isThisHome) return []
    const isSame =
      row.listed === listed &&
      row.homeId === homeId &&
      row.pairing === home.pairing &&
      row.scope === home.scope
    return isSame ? [] : [{ ...row, ...home, homeId, listed }]
  })

/** Hears `home`'s list (`movedBy`), and says whether anything moved. */
export async function heardLeft(
  db: SqlDriver,
  homeIdOf: (one: LeftSession) => string | null,
  home: LeftFor
): Promise<boolean> {
  const left = await everyLeft(db)
  const moved = movedBy(left, homeIdOf, home)
  if (moved.length === 0) return false
  const homeIds = new Map(left.map(({ id, homeId }) => [id, homeId]))
  await db.transaction(async () => {
    // Paired anew, every one of them moves alike: many to a statement.
    for (const listed of [true, false]) {
      const ids = moved.flatMap((row) =>
        row.listed === listed ? [row.id] : []
      )
      for (let i = 0; i < ids.length; i += AT_ONCE) {
        const some = ids.slice(i, i + AT_ONCE)
        await db.run(
          `UPDATE device_session_left SET pairing = ?, scope = ?, listed = ?
           WHERE id IN (${some.map(() => "?").join(", ")})`,
          [home.pairing, home.scope, listed ? 1 : 0, ...some]
        )
      }
    }
    for (const { id, homeId } of moved)
      if (homeIds.get(id) !== homeId)
        await db.run(
          "UPDATE device_session_left SET home_id = ? WHERE id = ?",
          [homeId, id]
        )
  })
  return true
}
