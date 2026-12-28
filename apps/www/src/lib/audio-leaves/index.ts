/**
 * A recording's audio leaving this phone while its row stays: what the takes
 * desks, the spoken reflections and the scene notes all let audio go through,
 * on home's word that it holds it (LG1, `lib/home-link/voice-let-go`) or that
 * it was deleted for good (LA19). A mark goes beside the audio first, in the
 * same database, so a row whose audio went is never taken for one whose audio
 * never landed: where the list has no room, and where the app is killed
 * before the device saved the list's last write. The list says a row is on
 * home only once its audio has gone, so a removal cut short leaves the row as
 * it was: still this phone's, sent and counted as any other, whatever home it
 * is paired with next (HP1). One home deleted is marked before its audio
 * goes, and its removal finished at the next start. Where the store's list
 * may lack a row (KS1), the mark keeps the row too, as it read when it left.
 *
 * **AUL1 (promise): audio home's word lets go leaves however full the phone
 * is, and its row stays.**
 *
 * - _Claim:_ once a start has read the shelf, `letGo` and `letGoDeleted`
 *   remove the audio of every row they are given that may leave, once a mark
 *   beside the audio, or the store's list, says it leaves, and for `letGo`
 *   only while home's word still stands. The mark goes into the list as soon
 *   as that can be written, and stays until a start finds the list saved with
 *   it. A row whose audio left is never taken for one whose audio never
 *   landed (`sweep`), and one whose audio is still here never reads as on
 *   home for a mark alone. `letGoDeleted` removes the audio of an id no row
 *   can be read of as well, marked first the same way (#4416). The game bites
 *   (`lib/game-bites`), whose store is their own, let go of one deleted for
 *   good the same where a row can be read of it, and with no mark where none
 *   can: nothing here lists it, and what home deleted stays noted until its
 *   audio has gone (DHG1). They say no while it is here (#4422).
 * - _Family:_ this device's storage (room, full with copies of home's to
 *   drop, full with none, unreadable) × the audio's room (some, none) × why
 *   it goes (held, deleted, held and then deleted) × whether a row names it
 *   × how many go at once ×
 *   the app closed, or a write failed, between the mark, the list's write and
 *   the removal × home's word standing or not by the time the audio would go
 *   (paired again) × the list's write lost to a kill, the row with it or not
 *   × a start before (read the shelf, or couldn't) and after, the storage
 *   still full or not × the store (a takes desk, the reflections, the scene
 *   notes; the game bites, of one deleted).
 * - _Proof:_ `__tests__/index.test.ts` (each state, over rows in memory), and
 *   each store's own: `lib/takes-desk/__tests__/audio-leaves.test.ts`,
 *   `lib/held-list/__tests__` (the row lost with the list's write),
 *   `lib/reflection-voice/__tests__`, `lib/scene-voice/runtime.test.ts`, and
 *   the bites' in `lib/home-link/__tests__/voice-held-bites.test.ts`.
 * - _Tolerance:_ with neither storage to be written, or the shelf not to be
 *   read, nothing leaves, and the caller hears so. While the shelf hangs,
 *   what lets go waits on it. A removal cut short on home's word that it
 *   holds the audio is finished on that word again, at the next launch
 *   (SWP1). A page loaded again without the app closing counts as a start, so
 *   a kill in the seconds after it can still lose what the list said. Where
 *   the shelf takes no mark and the list does, or an earlier build marked the
 *   list first, a removal cut short is seen once the next start has read the
 *   shelf, moments later; until then its row reads as on home. Where the
 *   shelf took no mark, even once the audio had gone, a kill before the list
 *   was saved loses the row with its audio's leaving, or what home's delete
 *   said of it. A scene note home deleted while the list of notes couldn't be
 *   read stays, saying it is on home, though its sound has gone. A game bite
 *   with a row goes only once its record can be written; until then what home
 *   deleted stays noted, and it is tried again. The soundbites and Studio's takes keep row and audio in one
 *   database, and mark both in one write of their own.
 *
 * **SV1 (retired): the sweep lets go only a note whose audio never landed.**
 * _Retired:_ the scene notes' own sweep went; `sweep` here is every such
 * store's, and its half of AUL1 says the same of all of them.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { TakeShelf } from "@some-ui/voice-capture"

import { shelfStart } from "@/lib/held-list/start"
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

/** Whether home's word that it holds these still stands (HP1). */
export type Stands = () => boolean

/** `item` as the shelf has it: heard from home, or here though it was marked. */
export function asLeft<T extends { readonly onHome?: true }>(
  item: T,
  said: ReturnType<AudioLeaves["left"]>
): Omit<T, "onHome"> & { readonly onHome?: true } {
  if (said === undefined) return item
  if (said !== "here") return { ...item, onHome: true, ...said }
  const { onHome: _marked, ...here } = item
  return here
}

export type AudioLeavesPorts = {
  /** What names the store in the native log. */
  readonly port: string
  /** The store's shelf, each removal through it noted (SWP1). */
  readonly sound: () => SoundShelf
  /** The same shelf, noting nothing. */
  readonly shelf: () => TakeShelf
  /** Every row the store lists, as its list says. */
  readonly rows: () => ReadonlyArray<AudioRow>
  /**
   * Marks these rows on home in the list, and deleted at `deletedAt` when
   * given, each once. False when the device wouldn't store it.
   */
  readonly mark: (ids: ReadonlyArray<string>, deletedAt?: number) => boolean
  /**
   * What a mark keeps of the row, for a store whose list may be behind it
   * after a kill (KS1, `lib/held-list`), and that store's own reading of what
   * sits on the shelf, before a start says which rows have no audio.
   */
  readonly beside?: {
    readonly entry: (id: string) => object | undefined
    /** The rows the list itself has: a change to one it lacks isn't in it. */
    readonly listed: () => ReadonlySet<string>
    /** Whether the shelf says more of a row than the list was saved with. */
    readonly isBehind: (id: string) => boolean
    /** Keeps what the takes about to go say of others; rejects unread. */
    readonly keepReplaced: () => Promise<void>
    readonly open: () => Promise<unknown>
  }
  /** Rows read otherwise than before, though the list may not have changed. */
  readonly changed: () => void
  /** Lets these rows go: their audio never landed. */
  readonly drop: (ids: ReadonlyArray<string>) => void
}

export type AudioLeaves = {
  /**
   * What the shelf says of `id` that the list doesn't: its audio left
   * (`Left`), or is still here though the list says it left ("here").
   */
  readonly left: (id: string) => Left | "here" | undefined
  /** The ids of the audio on this phone. */
  readonly stored: () => Promise<ReadonlyArray<string>>
  /** The ids of the marks beside where `id`'s audio is or was. */
  readonly marks: (id: string) => ReadonlyArray<string>
  /** The rows of these ids went from the list: their audio and marks go. */
  readonly remove: (ids: ReadonlyArray<string>) => Promise<void>
  /**
   * Lets go of the audio of each row home holds, while that word `stands`
   * (it does unless given), once a start has read the shelf: before that the
   * list may say less of a row than the shelf does. Rejects when it couldn't.
   */
  readonly letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: Stands
  ) => Promise<void>
  /**
   * The same, of each row home deleted for good, marked so; one named that
   * isn't listed may be on the shelf alone, so that is read all the same.
   * Audio here under one of these ids that no row names goes too (#4416).
   */
  readonly letGoDeleted: (deleted: ReadonlySet<string>) => Promise<void>
  /**
   * A start's: finishes what was cut short, writes into the list what is
   * marked beside the audio, and lets go of a row whose audio never landed.
   * Never rejects: says whether it could read the shelf.
   */
  readonly sweep: () => Promise<boolean>
  /** Whether a start has read the shelf: now, or once one has (`shelfStart`). */
  readonly isRead: () => boolean
  readonly read: () => Promise<boolean>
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
export function leftOf(stored: string): { id: string; left: Left } | null {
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
  /** Rows whose audio left, by a mark beside where it was. */
  const left = new Map<string, Left>()
  /** Ids marked beside their audio, which is still here: a removal cut short. */
  const leaving = new Map<string, Left>()
  /** Rows the list says are on home whose audio is here. */
  const here = new Set<string>()

  /** The list as this page load found it. */
  let found: ReadonlyArray<AudioRow> | null = null

  /**
   * One at a time: a start reading the shelf while a pass takes audio off it
   * would otherwise read as here what has just gone.
   */
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const run = last.then(act)
    // Ignored: the caller hears it; the next one only waits for its end.
    last = run.catch(() => undefined)
    return run
  }

  /** The rows, with what the shelf says of them. */
  const rows = (): ReadonlyArray<AudioRow> =>
    ports.rows().map((row) => {
      const went = left.get(row.id)
      if (went === undefined && here.has(row.id) && !row.deleted)
        return { ...row, onHome: false }
      return went === undefined
        ? row
        : {
            ...row,
            onHome: true,
            deleted: row.deleted || went.deletedAt !== undefined,
          }
    })

  const stored = async (): Promise<ReadonlyArray<string>> => {
    const audio: Array<string> = []
    const marks = new Map<string, Left>()
    for (const id of await ports.shelf().ids()) {
      const went = leftOf(id)
      if (went === null) audio.push(id)
      else marks.set(went.id, { ...marks.get(went.id), ...went.left })
    }
    const has = new Set(audio)
    for (const id of left.keys()) if (has.has(id)) left.delete(id)
    for (const [id, went] of marks) {
      if (has.has(id)) {
        leaving.set(id, { ...leaving.get(id), ...went })
        left.delete(id)
      } else {
        leaving.delete(id)
        left.set(id, { ...left.get(id), ...went })
      }
    }
    here.clear()
    for (const { id, onHome } of ports.rows())
      if (onHome && has.has(id)) here.add(id)
    return audio
  }

  /**
   * Writes `id`'s mark with the row as it reads. The shelf looks for room
   * before it writes, so what is done to the row meanwhile finds no mark to
   * be noted beside: it is written after, once `landed` has the mark known.
   */
  const writeMark = async (
    id: string,
    deletedAt?: number,
    landed = (): unknown => undefined
  ): Promise<void> => {
    const at = leftId(id, deletedAt)
    const entry = ports.beside?.entry(id)
    await ports.shelf().put(at, new Blob([]), entry)
    landed()
    const now = ports.beside?.entry(id)
    if (now !== undefined && JSON.stringify(now) !== JSON.stringify(entry))
      await ports.shelf().note(at, now)
  }

  /**
   * Marks these rows beside the audio, then, those home deleted, in the
   * list. Where the shelf takes no mark the list says it instead. Gives
   * those one of them says, and what kept it from saying the rest.
   */
  const mark = async (
    ids: ReadonlyArray<string>,
    deletedAt?: number
  ): Promise<{
    readonly said: ReadonlyArray<string>
    /** Those the list alone says. */
    readonly unmarked: ReadonlyArray<string>
    readonly failed: { readonly error: unknown } | null
  }> => {
    const marked = new Set<string>()
    let failed: { readonly error: unknown } | null = null
    try {
      for (const id of ids) {
        const was = { ...left.get(id), ...leaving.get(id) }
        // One deleted before keeps its first time, so it has one such mark.
        const said = deletedAt === undefined ? was : { deletedAt, ...was }
        const at = deletedAt === undefined ? undefined : said.deletedAt
        await writeMark(id, at, () => leaving.set(id, said))
        marked.add(id)
      }
    } catch (error) {
      failed = { error }
    }
    // One the list lacks would be said by it to have left nowhere that lasts.
    const listed = failed === null ? undefined : ports.beside?.listed()
    const unmarked = ids.filter(
      (id) => !marked.has(id) && listed?.has(id) !== false
    )
    if (deletedAt === undefined) {
      // The list says it before the audio goes: until it has, each is here.
      for (const id of unmarked) here.add(id)
    }
    const inList = deletedAt === undefined ? unmarked : [...marked, ...unmarked]
    const wrote = inList.length === 0 || ports.mark(inList, deletedAt)
    const byList = wrote ? unmarked : []
    return { said: [...marked, ...byList], unmarked: byList, failed }
  }

  /**
   * At a start: `saved` is the list as this start found it. A mark it says
   * too is done with, unless the shelf says more of the row; the rest go into
   * the list, in one write for each time they left. One of a row the list
   * doesn't name stays: its entry may be one this build can't read.
   */
  const settle = async (saved: ReadonlyArray<AudioRow>): Promise<void> => {
    const was = new Map(saved.map((row) => [row.id, row]))
    // One the shelf alone had is among them now (`beside`).
    const now = new Set(ports.rows().map(({ id }) => id))
    const done: Array<string> = []
    const owed = new Map<number | undefined, Array<string>>()
    for (const [id, { deletedAt }] of left) {
      const row = was.get(id)
      if (row === undefined && !now.has(id)) continue
      if (row?.onHome === true && (deletedAt === undefined || row.deleted)) {
        if (ports.beside?.isBehind(id) !== true) done.push(id)
      } else owed.set(deletedAt, [...(owed.get(deletedAt) ?? []), id])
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
    const deletedAt = leaving.get(id)?.deletedAt ?? left.get(id)?.deletedAt
    return deletedAt === undefined
      ? [leftId(id)]
      : [leftId(id), leftId(id, deletedAt)]
  }

  const release = async (
    named: ReadonlySet<string>,
    stands: Stands,
    deletedAt?: number
  ): Promise<void> => {
    const going = (): ReadonlyArray<AudioRow> =>
      rows().filter((row) => row.waits !== true && named.has(row.id))
    // Nothing named, or no longer on this word: the shelf isn't opened.
    if (going().length === 0 || !stands()) return
    const audio = new Set(await stored())
    // Read again after the wait. One home deleted before whose audio is
    // still here goes on this pass: its removal was cut short.
    const now = going().filter(
      (row) =>
        !row.onHome ||
        audio.has(row.id) ||
        (deletedAt !== undefined && !row.deleted)
    )
    if (now.length === 0) return
    const unsaid = now
      .filter((row) => deletedAt === undefined || !row.deleted)
      .map(({ id }) => id)
    const { said, unmarked, failed } = await mark(unsaid, deletedAt)
    const ids = now
      .map(({ id }) => id)
      .filter((id) => said.includes(id) || !unsaid.includes(id))
    // Nothing goes, so nothing is told: who hears of a change lets go again.
    if (failed !== null && ids.length === 0) throw failed.error
    if (deletedAt !== undefined) ports.changed()
    // Marking many takes a while, and the phone may be paired anew by now.
    // Its audio stays, and its row reads as it did.
    if (!stands()) return
    const leaves = ids.filter((id) => audio.has(id))
    // On home's word that it holds them, not noted: no start finishes it.
    if (leaves.length > 0)
      await (deletedAt === undefined ? ports.shelf() : ports.sound()).remove(
        leaves
      )
    for (const id of ids) {
      left.set(id, {
        ...(deletedAt !== undefined && unmarked.includes(id)
          ? { deletedAt }
          : {}),
        ...(leaving.get(id) ?? left.get(id)),
      })
      leaving.delete(id)
      here.delete(id)
    }
    // Room for these now, perhaps: the list may be killed before it is saved.
    for (const id of unmarked) {
      // Ignored: the list says it.
      await writeMark(id, left.get(id)?.deletedAt).catch(() => undefined)
    }
    // Only now, its audio gone. Unwritten, the mark beside it says it.
    if (deletedAt === undefined) ports.mark(ids)
    ports.changed()
    if (failed !== null && said.length < unsaid.length) throw failed.error
  }

  const start = async (): Promise<void> => {
    // Before the shelf is read: a row that lands meanwhile is none of these.
    const listed = new Set(ports.rows().map(({ id }) => id))
    // What this page load has written since may not be saved.
    const saved = (found ??= ports.rows())
    await stored()
    if (leaving.size > 0 || here.size > 0) ports.changed()
    // A row let go whose removal was cut short (its first mark's is noted,
    // which its audio's leaving never is) goes with every mark of it.
    const owed = new Set(ports.sound().owed())
    ports
      .sound()
      .owe(
        [...left.keys(), ...leaving.keys()]
          .filter((id) => !listed.has(id) && owed.has(leftId(id)))
          .flatMap(marksOf)
      )
    await ports.beside?.keepReplaced()
    // One on home, or deleted by it, is listed without its audio.
    await ports
      .sound()
      .finish(() => rows().flatMap(({ id, onHome }) => (onHome ? [] : [id])))
    await ports.beside?.open()
    const audio = new Set(await stored())
    // One home deleted, its audio still here.
    const deleted = rows()
      .filter(
        ({ id, deleted: gone }) =>
          audio.has(id) && (gone || leaving.get(id)?.deletedAt !== undefined)
      )
      .map(({ id }) => id)
    // Its entry goes with its audio, so its mark says all that one did first.
    for (const id of deleted) {
      // Ignored: where the shelf won't take it, it goes all the same, as home's word is.
      await writeMark(id, leaving.get(id)?.deletedAt).catch(() => undefined)
    }
    await ports.sound().remove(deleted)
    for (const id of deleted) {
      left.set(id, leaving.get(id) ?? {})
      leaving.delete(id)
      here.delete(id)
    }
    // One cut short as home held it stays as it was: its mark says nothing
    // now, unless what sits beside it is the only word of something done.
    const stale = [...leaving.keys()].filter(
      (id) => listed.has(id) && ports.beside?.isBehind(id) !== true
    )
    if (stale.length > 0) {
      const marks = stale.flatMap(marksOf)
      for (const id of stale) leaving.delete(id)
      await ports.shelf().remove(marks)
    }
    if (left.size > 0 || here.size > 0) ports.changed()
    const now = rows()
    const silent: Array<string> = []
    for (const { id, onHome } of now) {
      if (onHome || audio.has(id) || !listed.has(id)) continue
      // Written since the ids were read.
      if ((await ports.shelf().get(id)) === null) silent.push(id)
    }
    if (silent.length > 0) ports.drop(silent)
    await settle(saved)
  }

  const starting = shelfStart(() =>
    inTurn(start).then(
      () => true,
      (error: unknown) => {
        reportFailure({ port: ports.port, error: toIntentError(error) })
        return false
      }
    )
  )
  const ready = async (): Promise<void> => {
    if (!starting.isRead() && !(await starting.read()))
      throw new Error("the shelf couldn't be read")
  }

  return {
    left: (id) => left.get(id) ?? (here.has(id) ? "here" : undefined),
    stored: () => inTurn(stored),
    marks: marksOf,
    remove: async (ids): Promise<void> => {
      // Noted at once, and done in turn: a mark a pass is writing, left
      // behind, would bring its row back.
      ports.sound().owe([...ids, ...ids.flatMap(marksOf)])
      // The audio at once, ahead of a take it makes room for (RM1), which
      // waits for no pass: the shelf's cap would refuse it (KS1).
      const freed = ports
        .sound()
        .remove(ids)
        // Ignored: tried again below, whose failure the caller hears.
        .catch(() => undefined)
      await inTurn(async () => {
        await freed
        // Unread, there may be marks not known: a start finishes it, by its note.
        await stored()
        await ports.sound().remove([...ids, ...ids.flatMap(marksOf)])
      })
      for (const id of ids) {
        left.delete(id)
        leaving.delete(id)
        here.delete(id)
      }
    },
    letGo: async (homeHolds, stands = (): boolean => true): Promise<void> => {
      // Nothing named: the shelf isn't opened, but by a start still to read
      // it, which may find one.
      const names = (): boolean =>
        ports.rows().some(({ id }) => homeHolds.has(id))
      if (homeHolds.size === 0 || (starting.isRead() && !names())) return
      await ready()
      await inTurn(() => release(homeHolds, stands))
    },
    letGoDeleted: async (deleted): Promise<void> => {
      await ready()
      await inTurn(async () => {
        const at = Date.now()
        await release(deleted, () => true, at)
        // Its audio may be here with no row this build can read (KS1): the
        // owner deleted it all the same, and no later build is to find it.
        const listed = new Set(ports.rows().map(({ id }) => id))
        const rowless = (await stored()).filter(
          (id) => deleted.has(id) && !listed.has(id)
        )
        // Marked first, as a row's is: one that only can't be read just now
        // says it was deleted once it is.
        for (const id of rowless) {
          await ports.shelf().put(leftId(id, at), new Blob([]))
          left.set(id, { deletedAt: at })
        }
        await ports.sound().remove(rowless)
      })
    },
    sweep: starting.begin,
    isRead: starting.isRead,
    read: starting.read,
  }
}
