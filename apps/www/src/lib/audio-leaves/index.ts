/**
 * A recording's audio leaving this phone while its row stays: what the takes
 * desks, the spoken reflections and the scene notes all let audio go through,
 * on home's word that it holds it (LG1, `lib/home-link/voice-let-go`) or that
 * it was deleted for good (LA19). The row is marked first, so audio is never
 * gone from one that still reads as this phone's alone: beside the audio, in
 * the same database, and in the store's own list. The first stands where the
 * list has no room for it, and where the app is killed before the device
 * saved the list's last write.
 *
 * **AUL1 (promise): audio home's word lets go leaves however full the phone
 * is, and its row stays.**
 *
 * - _Claim:_ `letGo` and `letGoDeleted` remove the audio of every row they
 *   are given that may leave, once a mark beside the audio, or the store's
 *   list, says it left. The mark goes into the list as soon as that can be
 *   written, and stays until a start finds the list saved with it. A row
 *   whose audio left is never taken for one whose audio never landed
 *   (`sweep`).
 * - _Family:_ this device's storage (room, full with copies of home's to
 *   drop, full with none, unreadable) × the audio's room (some, none) × why
 *   it goes (held, deleted, held and then deleted) × how many go at once ×
 *   the app closed, or a write failed, between the mark, the list's write and
 *   the removal × the list's write lost to a kill × a start after, the
 *   storage still full or not × the store
 *   (a takes desk, the reflections, the scene notes).
 * - _Proof:_ `__tests__/index.test.ts` (each state, over rows in memory), and
 *   each store's own: `lib/takes-desk/__tests__/audio-leaves.test.ts`,
 *   `lib/reflection-voice/__tests__`, `lib/scene-voice/runtime.test.ts`.
 * - _Tolerance:_ with neither storage to be written nothing leaves, and the
 *   caller hears so. A removal cut short on home's word that it holds the
 *   audio is finished on that word again, at the next launch (SWP1). A page
 *   loaded again without the app closing counts as a start, so a kill in the
 *   seconds after it can still lose what the list said. The
 *   soundbites and Studio's takes keep row and audio in one database, and
 *   mark both in one write of their own.
 *
 * **SV1 (retired): the sweep lets go only a note whose audio never landed.**
 * _Retired:_ the scene notes' own sweep went; `sweep` here is every such
 * store's, and its half of AUL1 says the same of all of them.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { BlobShelf } from "@some-ui/voice-capture"

import type { SoundShelf } from "@/lib/sound-let-go"

/** A row as this reads it. */
export type AudioRow = {
  readonly id: string
  /** Its audio left for home, as the store's list says. */
  readonly onHome: boolean
  /** Home deleted it for good, as the store's list says. */
  readonly deleted: boolean
  /** It may not go yet: a take waiting for its Send. */
  readonly waits?: boolean
}

/** What a mark beside the audio says of a row: when home deleted it, if it did. */
type Left = {
  /** Ms since the epoch. */
  readonly deletedAt?: number
}

export type AudioLeavesPorts = {
  /** What names the store in the native log. */
  readonly port: string
  /** The store's shelf, each removal through it noted (SWP1). */
  readonly sound: () => SoundShelf
  /** The same shelf, noting nothing. */
  readonly shelf: () => BlobShelf
  /** Every row the store lists, as its list says. */
  readonly rows: () => ReadonlyArray<AudioRow>
  /**
   * Marks these rows on home in the list, and deleted at `deletedAt` when
   * given, each once. False when the device wouldn't store it.
   */
  readonly mark: (ids: ReadonlyArray<string>, deletedAt?: number) => boolean
  /** Whether the row's audio is being written. */
  readonly isSaving: (id: string) => boolean
  /** Rows read otherwise than before, though the list may not have changed. */
  readonly changed: () => void
  /** Lets these rows go: their audio never landed. */
  readonly drop: (ids: ReadonlyArray<string>) => void
}

export type AudioLeaves = {
  /** What the audio's own mark says of `id`, which the list doesn't yet. */
  readonly left: (id: string) => Left | undefined
  /** The ids of the audio on this phone. */
  readonly stored: () => Promise<ReadonlyArray<string>>
  /** The rows of these ids went from the list: their audio and marks go. */
  readonly remove: (ids: ReadonlyArray<string>) => Promise<void>
  /** Lets go of the audio of each row home holds. Rejects when it stays. */
  readonly letGo: (homeHolds: ReadonlySet<string>) => Promise<void>
  /** The same, of each row home deleted for good, marked so. */
  readonly letGoDeleted: (deleted: ReadonlySet<string>) => Promise<void>
  /**
   * A start's: finishes what was cut short, writes into the list what is
   * marked beside the audio, and lets go of a row whose audio never landed.
   * Never rejects.
   */
  readonly sweep: () => Promise<void>
}

/**
 * A mark beside the audio: an empty blob on the same shelf, which asks for no
 * room. Its id says all of it.
 */
const LEFT = "on-home:"
const leftId = (id: string, deletedAt?: number): string =>
  `${LEFT}${deletedAt === undefined ? "" : String(deletedAt)}:${id}`

/**
 * The row `stored`, an id on the shelf, says left; null for a row's own
 * audio. One written otherwise still says its row left, so it stays listed.
 */
function leftOf(stored: string): { id: string; left: Left } | null {
  if (!stored.startsWith(LEFT)) return null
  const rest = stored.slice(LEFT.length)
  const at = rest.indexOf(":")
  const deletedAt = Number(rest.slice(0, Math.max(at, 0)))
  return {
    id: rest.slice(at + 1),
    left: deletedAt > 0 ? { deletedAt } : {},
  }
}

export function audioLeaves(ports: AudioLeavesPorts): AudioLeaves {
  const left = new Map<string, Left>()

  /** The rows, with what is marked beside the audio. */
  const rows = (): ReadonlyArray<AudioRow> =>
    ports.rows().map((row) => {
      const went = left.get(row.id)
      return went === undefined
        ? row
        : {
            ...row,
            onHome: true,
            deleted: row.deleted || went.deletedAt !== undefined,
          }
    })

  const stored = async (): Promise<ReadonlyArray<string>> => {
    const here: Array<string> = []
    for (const id of await ports.shelf().ids()) {
      const went = leftOf(id)
      if (went === null) here.push(id)
      else left.set(went.id, { ...left.get(went.id), ...went.left })
    }
    return here
  }

  /**
   * Marks these rows beside the audio, then in the list. Rejects when
   * neither could be written.
   */
  const mark = async (
    ids: ReadonlyArray<string>,
    deletedAt?: number
  ): Promise<void> => {
    if (ids.length === 0) return
    let failed: { readonly error: unknown } | null = null
    try {
      for (const id of ids) {
        await ports.shelf().put(leftId(id, deletedAt), new Blob([]))
        left.set(id, {
          ...left.get(id),
          ...(deletedAt === undefined ? {} : { deletedAt }),
        })
      }
    } catch (error) {
      failed = { error }
    }
    if (!ports.mark(ids, deletedAt) && failed !== null) throw failed.error
  }

  /**
   * At a start: `saved` is the list as this start found it. A mark it says
   * too is done with; the rest go into the list, in one write for each time
   * they left. One of a row the list doesn't name stays: its entry may be one
   * this build can't read.
   */
  const settle = async (saved: ReadonlyArray<AudioRow>): Promise<void> => {
    const was = new Map(saved.map((row) => [row.id, row]))
    const done: Array<string> = []
    const owed = new Map<number | undefined, Array<string>>()
    for (const [id, { deletedAt }] of left) {
      const row = was.get(id)
      if (row === undefined) continue
      if (row.onHome && (deletedAt === undefined || row.deleted)) done.push(id)
      else owed.set(deletedAt, [...(owed.get(deletedAt) ?? []), id])
    }
    for (const [deletedAt, ids] of owed) ports.mark(ids, deletedAt)
    if (done.length === 0) return
    await ports
      .shelf()
      .remove(done.flatMap(marksOf))
      // Ignored: left on the shelf, one says again what the list does.
      .catch(() => undefined)
  }

  /** The ids `id`'s marks are kept under. */
  const marksOf = (id: string): ReadonlyArray<string> => {
    const deletedAt = left.get(id)?.deletedAt
    return deletedAt === undefined
      ? [leftId(id)]
      : [leftId(id), leftId(id, deletedAt)]
  }

  const release = async (
    named: ReadonlySet<string>,
    deletedAt?: number
  ): Promise<void> => {
    const going = (): ReadonlyArray<AudioRow> =>
      rows().filter((row) => row.waits !== true && named.has(row.id))
    // Nothing named: the shelf isn't opened.
    if (going().length === 0) return
    const here = new Set(await stored())
    const unmarked = (row: AudioRow): boolean =>
      !row.onHome || (deletedAt !== undefined && !row.deleted)
    // Read again after the wait. One marked earlier whose audio is still
    // here goes on this pass: its removal was cut short.
    const now = going().filter((row) => unmarked(row) || here.has(row.id))
    if (now.length === 0) return
    await mark(
      now.filter(unmarked).map(({ id }) => id),
      deletedAt
    )
    ports.changed()
    const leaving = now.map(({ id }) => id).filter((id) => here.has(id))
    // On home's word that it holds them, not noted: no start finishes it.
    if (leaving.length > 0)
      await (deletedAt === undefined ? ports.shelf() : ports.sound()).remove(
        leaving
      )
  }

  const start = async (): Promise<void> => {
    // Before the shelf is read: a row that lands meanwhile is none of these.
    const saved = ports.rows()
    const listed = new Set(saved.map(({ id }) => id))
    await stored()
    // One on home, or deleted by it, is listed without its audio.
    await ports
      .sound()
      .finish(() => rows().flatMap(({ id, onHome }) => (onHome ? [] : [id])))
    const here = new Set(await stored())
    if (left.size > 0) ports.changed()
    const now = rows()
    // One home deleted, its audio still here.
    await ports
      .sound()
      .remove(
        now.filter((row) => row.deleted && here.has(row.id)).map(({ id }) => id)
      )
    const silent: Array<string> = []
    for (const { id, onHome } of now) {
      if (onHome || here.has(id) || !listed.has(id)) continue
      if (ports.isSaving(id)) continue
      // Written since the ids were read, where a row comes before its audio.
      if ((await ports.shelf().get(id)) === null) silent.push(id)
    }
    if (silent.length > 0) ports.drop(silent)
    await settle(saved)
  }

  return {
    left: (id) => left.get(id),
    stored,
    remove: async (ids): Promise<void> => {
      const marks = ids.filter((id) => left.has(id)).flatMap(marksOf)
      await ports.sound().remove(ids)
      if (marks.length > 0) await ports.shelf().remove(marks)
      for (const id of ids) left.delete(id)
    },
    letGo: (homeHolds) => release(homeHolds),
    letGoDeleted: (deleted) => release(deleted, Date.now()),
    sweep: () =>
      start().catch((error: unknown) => {
        reportFailure({ port: ports.port, error: toIntentError(error) })
      }),
  }
}
