/**
 * The rows of a kept list this build can't read, kept apart until one can
 * (UR1, #4421). `openKept` copies a list with such a row aside whole and goes
 * on with the rows it could read, so nothing is lost and nothing finds it
 * either: a take has its sound to be found by (KS1, `lib/held-list/aside`),
 * and a written line has nothing. So each row a build couldn't read is noted
 * here, by itself, and put back into the list by the first build that reads
 * it. A build that couldn't read a row never showed it, so it can't have let
 * it go: what is noted here is exactly what may come back.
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
 *   writes, or only reads, or notes nothing, or runs twice; one still can't
 *   read it) × what is done since (the row said again, let go, its home copy
 *   let go; another added, the list at its cap) × the storage (room, or full
 *   as the row is noted or put back).
 * - _Proof:_ `__tests__/unread.test.ts` over the list itself, and each store's
 *   own: `lib/session-reflection/__tests__/unread.test.ts`,
 *   `lib/leetype-takes/index.test.ts`.
 * - _Tolerance:_ a row under an id the list has gives way to the list's. One
 *   damaged past reading stays noted, unshown. On a phone too full to note a
 *   row, its copy alone has it, and `fromCopy` speaks for it later. A copy
 *   that isn't a list, whole, is never read again. Of a copy an earlier build
 *   made, a set of quick answers doesn't come back, nor a reflection from
 *   before a phone remembered those let go (`LET_GO_SINCE`), nor a stop
 *   (C3020); and a reflection let go under a build from before that, put on the
 *   phone again since, comes back. The rows of other stores that move a value
 *   aside are #4460's.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf, openKept, writeKept } from "@some-ui/core-utils"

/** What a list that keeps the owner's words says of its rows. */
export type UnreadRows<T> = {
  readonly id: (item: T) => string
  /** When it was said, ms since the epoch: its place among the others. */
  readonly at: (item: T) => number
  /**
   * Whether a row that reads now, of a copy made by a build that noted
   * nothing, may come back though the list lacks it.
   */
  readonly fromCopy: (item: T) => boolean
  /** Whether it was let go, or is home's, whatever is noted. */
  readonly gone?: (item: T) => boolean
  /** Whether it may leave a full list for one that comes back. */
  readonly mayLeave?: (item: T) => boolean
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

export type RowsApart<T> = {
  /** The rows to put back beside `listed`, by when each was said, newest first. */
  readonly back: (listed: ReadonlyArray<T>) => ReadonlyArray<T>
  /** These are in the list as stored, or were let go of it. */
  readonly settled: (ids: ReadonlySet<string>) => void
}

/** The rows kept apart of the list under `key`, whose copies are under `prefix`. */
export function rowsApart<T>(
  storage: () => KeyedStorage | null,
  key: string,
  prefix: string,
  isItem: (value: unknown) => value is T,
  { id, at, fromCopy, gone = (): boolean => false }: UnreadRows<T>
): RowsApart<T> {
  const place = `${key}:unread`
  const NONE: Noted = { copies: 0, rows: [] }
  const open = (): Noted => openKept(storage(), place, readNoted, NONE).value
  const write = (noted: Noted): boolean =>
    writeKept(storage(), place, noted, readNoted)
  const copyAt = (n: number): string | null => {
    try {
      return storage()?.getItem(`${prefix}${n}`) ?? null
    } catch {
      return null
    }
  }

  /** Notes what each copy not looked through yet has that may come back. */
  const look = (listed: ReadonlySet<string>): Noted => {
    const was = open()
    let { copies } = was
    const rows = new Map(was.rows.map((row) => [JSON.stringify(row), row]))
    for (
      let copy = copyAt(copies + 1);
      copy !== null;
      copy = copyAt(copies + 1)
    ) {
      copies += 1
      const list: unknown = jsonOf(copy)
      if (!Array.isArray(list)) continue
      const each: ReadonlyArray<unknown> = list
      for (const row of each)
        if (isItem(row) ? !listed.has(id(row)) && fromCopy(row) : true)
          rows.set(JSON.stringify(row), row)
    }
    if (copies === was.copies) return was
    const noted = { copies, rows: [...rows.values()] }
    // Ignored where there is no room: looked through again at the next read.
    write(noted)
    return noted
  }

  return {
    back(listed): ReadonlyArray<T> {
      const has = new Set(listed.map(id))
      const { rows } = look(has)
      const back = new Map<string, T>()
      for (const row of rows)
        if (isItem(row) && !has.has(id(row)) && !gone(row))
          back.set(id(row), row)
      return [...back.values()].sort((a, b) => at(b) - at(a))
    },
    settled(ids): void {
      const noted = open()
      const rows = noted.rows.filter((row) => !isItem(row) || !ids.has(id(row)))
      if (rows.length < noted.rows.length) write({ ...noted, rows })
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
