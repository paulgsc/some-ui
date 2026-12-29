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
 * reaches the limit. Shared marks say it on Settings alone; whether they go
 * on dropping is the owner's to say (paulgsc/some-ui#4499). `limit` is at
 * least 1.
 *
 * With `order`, the list is kept in it instead, and past `limit` its last
 * goes, which may be the one just put. With `unread`, a row this build can't
 * read comes back into the list once one can (UR1, `./unread`), which every
 * list of the owner's own words or answers asks for.
 */
import type { Kept } from "@some-ui/core-utils"
import {
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

import type { Back, UnreadRows } from "./unread"
import { putBack, rowsApart } from "./unread"

export type { UnreadRows } from "./unread"

/** The list as opened, with what came back into it and isn't stored yet. */
type Open<T> = Kept<Array<T>> & { readonly back: Back<T> }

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
  order?: (a: T, b: T) => number,
  unread?: UnreadRows<T>
): {
  read: () => Array<T>
  /**
   * Puts `item` first, replacing the one `same` matches, dropping the oldest
   * past `limit`.
   */
  put: (item: T, same: (other: T) => boolean) => Put
  /** Writes `items`, as many as `limit`, in place of the list's. */
  replace: (items: ReadonlyArray<T>) => boolean
  remove: (same: (other: T) => boolean) => boolean
  /** Rewrites each item in place, keeping the order. Says whether it stored. */
  update: (change: (item: T) => T) => boolean
} {
  const items = onJson(salvageList(isItem))
  const store = (next: ReadonlyArray<T>): boolean =>
    writeKept(
      localStorageOrNull(),
      key,
      (order === undefined ? next : [...next].sort(order)).slice(0, limit),
      items
    )
  const open = opener(key, items, isItem, store, unread, (kept, back) => {
    if (unread === undefined) return null
    const { at, mayLeave } = unread
    const says = mayLeave?.()
    const mayGo = (item: T): boolean => says?.(item) === true
    // One that may leave itself takes only free room, never another's place:
    // so a read settles the list, and the next finds nothing to change.
    const stays = back.filter((item) => !mayGo(item))
    const over = kept.length + stays.length - limit
    // The oldest that may, for as many as come back past the limit.
    const leaving = new Set(
      over <= 0 ? [] : [...kept].reverse().filter(mayGo).slice(0, over)
    )
    const staying = kept.filter((item) => !leaving.has(item))
    const coming = [...stays, ...back.filter(mayGo)]
      .slice(0, Math.max(0, limit - staying.length))
      .sort((a, b) => at(b) - at(a))
    return { next: putBack(staying, coming, at), coming }
  })
  const { write } = open
  const change = (next: (kept: Array<T>) => Array<T>): boolean => {
    const kept = open.now()
    return write(next(kept.value), kept)
  }
  return {
    read: () => open.now().value,
    put: (item, same): Put => {
      const kept = open.now()
      const next = [item, ...kept.value.filter((x) => !same(x))]
      if (!write(next, kept)) return "unwritable"
      return next.length >= limit ? "at-limit" : "kept"
    },
    replace: (next) => write([...next], open.now()),
    remove: (same) => change((kept) => kept.filter((x) => !same(x))),
    update: (each) => change((kept) => kept.map(each)),
  }
}

/**
 * How a list is opened and written with its rows kept apart (`./unread`):
 * `now` puts back what may come, as `merge` places it, and stores it so;
 * where that doesn't fit it is shown all the same, and goes in with the next
 * write, which lets it go too where that write leaves it out.
 */
function opener<T>(
  key: string,
  items: Parameters<typeof openKept<Array<T>>>[2],
  isItem: (value: unknown) => value is T,
  store: (next: ReadonlyArray<T>) => boolean,
  unread: UnreadRows<T> | undefined,
  merge: (
    kept: ReadonlyArray<T>,
    back: ReadonlyArray<T>
  ) => { next: Array<T>; coming: ReadonlyArray<T> } | null
): {
  now: () => Open<T>
  write: (next: ReadonlyArray<T>, from: Open<T>) => boolean
} {
  const apart =
    unread === undefined
      ? null
      : rowsApart(localStorageOrNull, key, `${key}:unreadable:`, isItem, unread)
  const write = (
    next: ReadonlyArray<T>,
    { back, writable }: Open<T>
  ): boolean =>
    apart === null ? store(next) : writable && apart.write(next, back, store)
  // Looked up on each call: the viewer's in-memory copy
  // (`lib/demo/viewer-storage`) or a test's may replace it.
  const now = (): Open<T> => {
    const kept = openKept<Array<T>>(localStorageOrNull(), key, items, [])
    const nothing = { ...kept, back: new Map<string, T>() }
    if (apart === null) return nothing
    const found = apart.back()
    const merged = found.length === 0 ? null : merge(kept.value, found)
    if (merged === null || merged.coming.length === 0) return nothing
    const back = new Map(merged.coming.map((row) => [apart.name(row), row]))
    const opened = { value: merged.next, writable: kept.writable, back }
    // Stored whole or not at all: `back` tells the next write what waits.
    return kept.writable && apart.write(merged.next, new Map(), store, true)
      ? { ...opened, back: new Map() }
      : opened
  }
  return { now, write }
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
  isItem: (value: unknown) => value is T,
  unread?: UnreadRows<T>
): {
  read: () => Array<T>
  append: (item: T) => Appended
} {
  const items = onJson(salvageList(isItem))
  const store = (next: ReadonlyArray<T>): boolean =>
    writeKept(localStorageOrNull(), key, next, items)
  const open = opener(key, items, isItem, store, unread, (kept, back) => {
    if (unread === undefined) return null
    // Oldest first, as the list is, and only as many as it has room for.
    const coming = [...back].reverse().slice(0, Math.max(0, max - kept.length))
    const next = putBack([...kept].reverse(), coming, unread.at).reverse()
    return { next, coming }
  })
  return {
    read: () => open.now().value,
    append: (item): Appended => {
      const kept = open.now()
      if (!kept.writable) return "unwritable"
      if (kept.value.length >= max) return "full"
      return open.write([...kept.value, item], kept) ? "kept" : "unwritable"
    },
  }
}
