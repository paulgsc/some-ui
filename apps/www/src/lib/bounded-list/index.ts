/**
 * A newest-first list in `localStorage`, never longer than `limit`, read and
 * written through core-utils' `openKept`/`writeKept`: a value it cannot read
 * whole (bad JSON, an item `isItem` rejects, such as an older shape) is
 * copied aside under `<key>:unreadable:` before anything is written over it,
 * and the items it could read stay. Where nothing can be read or copied
 * aside (no storage, or a full one), every write is refused and said so
 * (`false`, or `unwritable` from a `put`): a store built on it decides
 * whether that matters.
 *
 * A `put` at the limit makes room by dropping the oldest, so it answers
 * `at-limit` (`Put`) from the write that fills the list on. The aim is that
 * each caller says so before the first one goes, or says why it never
 * reaches the limit (paulgsc/some-ui#2122, SM3); shared marks don't yet. `limit` is at least 1.
 *
 * With `order`, the list is kept in it instead, and past `limit` its last
 * goes, which may be the one just put.
 */
import type { Kept } from "@some-ui/core-utils"
import {
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

/**
 * What a `put` came to: `kept` with room for more; `at-limit`, kept, with the
 * list at its limit, so the next new item replaces the oldest (and one new
 * while it already was at its limit just did); `unwritable`, not kept (full or
 * missing storage). Not `appendList`'s `full`, which refuses the item: the
 * two words differ so neither answer reads as the other.
 */
type Put = "kept" | "at-limit" | "unwritable"

export function boundedList<T>(
  key: string,
  limit: number,
  isItem: (value: unknown) => value is T,
  order?: (a: T, b: T) => number
): {
  read: () => Array<T>
  /**
   * Puts `item` first, replacing the one `same` matches, and rewrites the
   * others with `others` in the same write, dropping the oldest past `limit`.
   */
  put: (item: T, same: (other: T) => boolean, others?: (other: T) => T) => Put
  remove: (same: (other: T) => boolean) => boolean
  /** Rewrites each item in place, keeping the order. Says whether it stored. */
  update: (change: (item: T) => T) => boolean
} {
  const items = onJson(salvageList(isItem))
  // Looked up on each call: the viewer's in-memory copy
  // (`lib/demo/viewer-storage`) or a test's may replace it.
  const open = (): Kept<Array<T>> =>
    openKept(localStorageOrNull(), key, items, [])
  const write = (next: Array<T>): boolean =>
    writeKept(
      localStorageOrNull(),
      key,
      (order === undefined ? next : [...next].sort(order)).slice(0, limit),
      items
    )
  const change = (next: (kept: Array<T>) => Array<T>): boolean =>
    write(next(open().value))
  return {
    read: () => open().value,
    put: (item, same, others = (other): T => other): Put => {
      const next = [
        item,
        ...open()
          .value.filter((x) => !same(x))
          .map(others),
      ]
      if (!write(next)) return "unwritable"
      return next.length >= limit ? "at-limit" : "kept"
    },
    remove: (same) => change((kept) => kept.filter((x) => !same(x))),
    update: (each) => change((kept) => kept.map(each)),
  }
}

/** What appending came to. */
export type Appended = "kept" | "full" | "unwritable"

/**
 * An oldest-first list in `localStorage` that only grows (CLAUDE.md, "Never
 * lose the record"): an item is added after the others and never rewritten
 * or dropped, and once `max` are kept a new one is refused (`full`) rather
 * than making room. Read and written as `boundedList` is.
 */
export function appendList<T>(
  key: string,
  max: number,
  isItem: (value: unknown) => value is T
): {
  read: () => Array<T>
  append: (item: T) => Appended
} {
  const items = onJson(salvageList(isItem))
  const open = (): Kept<Array<T>> =>
    openKept(localStorageOrNull(), key, items, [])
  return {
    read: () => open().value,
    append: (item): Appended => {
      const kept = open()
      if (!kept.writable) return "unwritable"
      if (kept.value.length >= max) return "full"
      return writeKept(localStorageOrNull(), key, [...kept.value, item], items)
        ? "kept"
        : "unwritable"
    },
  }
}
