/**
 * The rows of a kept list this build can't read, kept apart until one can
 * (UR1, #4421). `openKept` copies a list with such a row aside whole and goes
 * on with the rows it could read, so nothing is lost and nothing finds it
 * either: a take has its sound to be found by (KS1, `lib/held-list/aside`),
 * and a written line has nothing. So a write that leaves such a row out of the
 * list notes it here first, by itself, and the first build that reads it puts
 * it back. A build that couldn't read a row never showed it, so it can't have
 * let it go: what is noted here is exactly what may come back. A row is the
 * list's or noted here, never both for long: each look forgets the notes of
 * what the list holds, so one let go from the list has none to come back by.
 *
 * A copy an earlier build made, which noted nothing, says less: a row of it
 * that reads now may be one that build read too, and that was let go since.
 * `fromCopy` says of such a row whether it may come back all the same.
 *
 * **UR1 (promise): a row of the owner's words set aside comes back once a
 * build can read it, and one let go since stays gone.**
 *
 * - _Claim:_ a list made with `unread` (`../bounded-list`) holds, at the first
 *   read by a build that can read it, each row noted here that it lacks,
 *   among the others by when it was said; one the list lets go, or `gone`
 *   names, never comes back.
 * - _Family:_ the list (the written reflections, plain and the phone's; the
 *   LeetType answer notes; the notes on an episode; Clock's records; a
 *   session's stops and counts; the answers owed) × why a row couldn't be
 *   read (a later build's, damaged) × the builds between (the older one
 *   writes, or only reads, or notes nothing, or runs twice, or writes the
 *   list as it was once before; one still can't read it) × what is done since
 *   (the row said again, let go by either build, its home copy let go;
 *   another added or let go, the list at its cap) × the storage (room, or full
 *   as the row is noted, put back or forgotten).
 * - _Proof:_ `__tests__/unread.test.ts` over the list itself, and each store's
 *   own, under "UR1": `lib/session-reflection/__tests__/unread.test.ts` (the
 *   answers owed too), `lib/leetype-takes/index.test.ts`,
 *   `lib/episode-feedback/__tests__/store.test.ts`,
 *   `lib/clock/__tests__/records.test.ts`,
 *   `lib/session-stop/__tests__/index.test.ts`.
 * - _Tolerance:_ a row under an id the list has gives way to the list's. In
 *   a full list (LeetType's notes, Clock's records, the notes on an episode)
 *   one waits, noted and unshown, until there is a place. One damaged past
 *   reading stays noted, unshown. On a phone too full to note a
 *   row, the write that would leave it out is refused, and says so. A copy
 *   that isn't a list, whole, is never read again, nor one an earlier build
 *   made that says just what one looked through already did. Of a copy an
 *   earlier build made, a set of quick answers, a stop, a count and answers
 *   owed don't come back, unless a build from UR1 on that couldn't read them
 *   either noted them first (C3020). A written reflection let go under a build
 *   from before a phone remembered those comes back, and can be let go again
 *   (C2877). A build that couldn't read a session's quick answers can't take
 *   them back: one taken back there comes back as it was given before, and so
 *   does the whole set let go, unless the one let go was that very one. An app killed between the two writes of a phone too full
 *   for the note beside the list leaves a row to its copy, as if by an earlier
 *   build. The rows of other stores that move a value aside are #4460's.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  isRecord,
  jsonOf,
  openKept,
  removeRecord,
  writeKept,
  writeText,
} from "@some-ui/core-utils"

/** What a list that keeps the owner's words says of its rows. */
export type UnreadRows<T> = {
  /**
   * What names a row, read off one this build can't otherwise read too; not
   * a string where it has no name. Its `id` where not given.
   */
  readonly id?: (row: Readonly<Record<string, unknown>>) => unknown
  /** When it was said, ms since the epoch: its place among the others. */
  readonly at: (item: T) => number
  /**
   * Whether a row that reads now, of a copy made by a build that noted
   * nothing, may come back though the list lacks it.
   */
  readonly fromCopy: (item: T) => boolean
  /** Asked once a look: which were let go, or are home's, whatever is noted. */
  readonly gone?: () => (item: T) => boolean
  /** Asked once a look: which may leave a full list for one that comes back. */
  readonly mayLeave?: () => (item: T) => boolean
}

type Noted = {
  /** How many of the copies set aside were looked through. */
  readonly copies: number
  readonly rows: ReadonlyArray<unknown>
}

const readNoted = (raw: string): { value: Noted; whole: boolean } | null => {
  const value = jsonOf(raw)
  if (!isRecord(value) || !Array.isArray(value.rows)) return null
  const { copies, rows } = value
  return typeof copies === "number"
    ? { value: { copies, rows }, whole: true }
    : null
}

const NONE: Noted = { copies: 0, rows: [] }
const NEVER = (): boolean => false

/** The rows that came back and aren't stored in the list yet, by name. */
export type Back<T> = ReadonlyMap<string, T>

export type RowsApart<T> = {
  /** What names `item`. */
  readonly name: (item: T) => string
  /** The rows to put back in the list, by when each was said, newest first. */
  readonly back: () => ReadonlyArray<T>
  /**
   * Writes the list as `next` through `store`, noting each row stored now
   * that this build can't read, and forgetting each of `shown` that `next`
   * lets go. False, with all as it was, where the storage hasn't the room.
   * `forRead`, storing what came back as it is read, it never tries the list
   * before the notes: each read would write it and put it back.
   */
  readonly write: (
    next: ReadonlyArray<T>,
    shown: Back<T>,
    store: (next: ReadonlyArray<T>) => boolean,
    forRead?: boolean
  ) => boolean
}

/** The rows kept apart of the list under `key`, whose copies are under `prefix`. */
export function rowsApart<T>(
  storage: () => KeyedStorage | null,
  key: string,
  prefix: string,
  isItem: (value: unknown) => value is T,
  {
    id = ({ id: own }): unknown => own,
    at,
    fromCopy,
    gone = (): typeof NEVER => NEVER,
  }: UnreadRows<T>
): RowsApart<T> {
  const place = `${key}:unread`
  const open = (): Noted => openKept(storage(), place, readNoted, NONE).value
  const save = (noted: Noted): boolean =>
    writeKept(storage(), place, noted, readNoted)
  const textAt = (at: string): string | null => {
    try {
      return storage()?.getItem(at) ?? null
    } catch {
      return null
    }
  }
  const rowsOf = (text: string | null): ReadonlyArray<unknown> => {
    const list: unknown = text === null ? null : jsonOf(text)
    return Array.isArray(list) ? list : []
  }
  // One damaged past naming is known by all it says.
  const name = (row: unknown): string => {
    const own = isRecord(row) ? id(row) : null
    return typeof own === "string" ? own : JSON.stringify(row)
  }

  /**
   * What is noted, with what each copy not looked through yet has that may
   * come back, and without what the list stored now has: that is the list's,
   * whatever a write that was cut short left noted.
   */
  const look = (): {
    was: Noted
    now: Noted
    text: string | null
    /** How many copies there are, for the write over the list to count. */
    last: number
  } => {
    const was = open()
    const text = textAt(key)
    let { copies } = was
    let last = copies
    let copy = textAt(`${prefix}${last + 1}`)
    if (was.rows.length === 0 && copy === null)
      return { was, now: was, text, last }
    const listed = new Set(rowsOf(text).map(name))
    const letGo = gone()
    const rows = new Map(was.rows.map((row) => [name(row), row]))
    // The list's own copy, as it is stored now, waits for the write over it,
    // uncounted, and so do those after it, looked through all the same.
    let isOwnPassed = false
    while (copy !== null) {
      if (copy === text) isOwnPassed = true
      else
        for (const row of rowsOf(copy))
          if (!isItem(row) || fromCopy(row)) rows.set(name(row), row)
      last += 1
      if (!isOwnPassed) copies = last
      copy = textAt(`${prefix}${last + 1}`)
    }
    const left = [...rows].flatMap(([each, row]) =>
      listed.has(each) || (isItem(row) && letGo(row)) ? [] : [row]
    )
    const isAsNoted = JSON.stringify(left) === JSON.stringify(was.rows)
    const now =
      copies === was.copies && isAsNoted ? was : { copies, rows: left }
    return { was, now, text, last }
  }

  /** What was stored, put back as it was: it fitted, so it does again. */
  const putBackText = (text: string | null): void => {
    const store = storage()
    if (store === null) return
    if (text === null) removeRecord(store, key)
    else writeText(store, key, text)
  }

  return {
    name,
    back(): ReadonlyArray<T> {
      const { was, now } = look()
      // Ignored where there is no room: looked through again at the next read.
      if (now !== was) save(now)
      return now.rows.filter(isItem).sort((a, b) => at(b) - at(a))
    },
    write(next, shown, store, forRead = false): boolean {
      const { was, now, text, last } = look()
      const holds = new Set(next.map(name))
      const isLetGo = (row: unknown): boolean =>
        shown.has(name(row)) && !holds.has(name(row))
      const listed = rowsOf(text)
      const read = new Set(listed.filter(isItem).map(name))
      const leaving = listed.filter((row) => {
        const each = name(row)
        return !isItem(row) && !read.has(each) && !holds.has(each)
      })
      const keep = now.rows.filter((row) => !isLetGo(row))
      const noted: Noted = {
        copies: last,
        rows: [...keep, ...leaving],
      }
      const isSame =
        now === was &&
        last === now.copies &&
        leaving.length === 0 &&
        keep.length === was.rows.length

      /** The rows stored: `next`, or without those that came back, which wait. */
      const stored = (): ReadonlyArray<T> | null => {
        if (store(next)) return next
        const waits = next.filter((row) => shown.has(name(row)))
        const asNoted = waits.every(
          (row) => JSON.stringify(row) === JSON.stringify(shown.get(name(row)))
        )
        const others = next.filter((row) => !shown.has(name(row)))
        return waits.length > 0 && asNoted && store(others) ? others : null
      }

      if (isSame || save(noted)) {
        if (stored() !== null) return true
        if (!isSame) save(was)
        return false
      }
      if (forRead) return false
      // No room for the notes beside the list as it is: the list first, which
      // leaves the room of what it lets out, and as it was if they still don't
      // fit. Until then the copy has what a kill would leave out.
      const has = stored()
      if (has === null) return false
      const names = new Set(has.map(name))
      const rows = noted.rows.filter((row) => !names.has(name(row)))
      if (save({ ...noted, rows })) return true
      // Not noted, this write would lose a row, or let one go that comes back.
      const kept = new Set([...rows.map(name), ...names])
      const isSafe =
        leaving.length === 0 &&
        was.rows.every((row) => kept.has(name(row))) &&
        // A copy not counted as looked through has all it lets go of.
        (noted.copies === was.copies ||
          (![...shown.values()].some(isLetGo) &&
            listed.every((row) => kept.has(name(row)))))
      if (isSafe) return true
      putBackText(text)
      return false
    },
  }
}

/** `back` each put among `listed`, newest first, before the first said earlier. */
export function putBack<T>(
  listed: ReadonlyArray<T>,
  back: ReadonlyArray<T>,
  at: (item: T) => number
): Array<T> {
  const next = [...listed]
  for (const row of back) {
    const place = next.findIndex((each) => at(each) < at(row))
    next.splice(place < 0 ? next.length : place, 0, row)
  }
  return next
}
