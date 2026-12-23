/**
 * Home's copy of a kind on this phone (HOME-STATE HS1, #4050; `./kinds`,
 * `by: "copy"`): what home holds of it that this phone lacks, kept beside
 * the phone's own, so a screen shows home's record and not one phone's.
 *
 * - **Only what this phone lacks.** A record the phone holds itself is never
 *   kept twice, and one another phone's copy does not take as its own
 *   (`takes`, the kind's `stays`) is not kept at all. Past `maxBytes` the
 *   oldest (`order`) go from the copy, never from the phone's own record,
 *   whose storage this copy shares: home still holds them. When what
 *   else the phone keeps has no other room, the whole copy goes
 *   (`./copy-keys`), and the next start reads from the beginning.
 * - **Grow-only, by id.** A record is never edited, so the same id is the
 *   same record; one a kind says can grow (`grows`: a sitting still being
 *   played) is replaced by home's fuller one, in its place. What was kept is
 *   never let go for a later answer that lacks it: two answers land in
 *   either order to the same copy.
 * - **Records this build can't read are kept as home gave them**, so a
 *   later build reads them without asking home again. The view is the
 *   kind's to read (`./kinds`' reader).
 * - **One read at a time, and only in front.** Asked while a read runs,
 *   the copy reads once more after it, however many asked: every screen
 *   that shows the kind can ask as it opens, and a pull, the app coming
 *   back and a screen opening at once are one read. Each ask goes through
 *   the link's pace (`./pace`, HERD1). With the app in the background a
 *   read doesn't start, and one under way stops before its next ask.
 * - **A page at a time, read as every screen read of home is.** `pages`
 *   says what to ask from where the last read left off; each answer is
 *   read by `readHome` (`./home-read`), the one policy for a read of home,
 *   so this copy classifies no answer itself. Anything but a page `answer`
 *   reads (not paired, away, busy, older, unreadable) ends the read there,
 *   and the next one starts where it ended. Where each page stands alone
 *   (`apart`: one session each, newest first), one home can't give is
 *   passed over, for `pages` to ask again by a later read, and the first the copy
 *   has no room for ends the read, since the rest are older.
 * - **Home's, under the pairing it was read under.** A copy names the
 *   pairing it came from, and shows nothing once the phone is unpaired or
 *   paired again (with another home, a reset one, or after the account was
 *   deleted): the first read under the new pairing starts from the
 *   beginning, and nothing of the old home's is folded in again. While the
 *   pairing is still being read (the app starting), the copy shows what it
 *   holds, and a read asked then waits for the pairing to be known.
 * - **Any storage the page has.** In the capture build that is the page's
 *   in-memory storage (`lib/demo/viewer-storage`), and nothing is kept.
 */
import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  createListeners,
  isRecord,
  onJson,
  openKept,
  writeKept,
} from "@some-ui/core-utils"
import type { z } from "zod"

import { readHome } from "./home-read"
import type { Pairing } from "./model"
import type { Asked } from "./while-busy"

/** A record as the copy keeps it: an id, whatever else home gave. */
export type Held = { readonly id: string } & Readonly<Record<string, unknown>>

export const isHeld = (v: unknown): v is Held =>
  isRecord(v) && typeof v.id === "string"

/**
 * The copy: what home holds that this phone lacks, where its last read left
 * off (null before one), and the pairing it was read under (null before one).
 */
export type Copy<C> = {
  readonly held: ReadonlyArray<Held>
  readonly through: C | null
  readonly pairing: string | null
}

/** The copy before any read. */
export const EMPTY_COPY: Copy<never> = {
  held: [],
  through: null,
  pairing: null,
}

/** What a copy shows when it isn't this pairing's: nothing, the same array each time. */
const NONE: ReadonlyArray<Held> = []

/** What a kind's copy is told about it. */
export type CopySpec<P, C> = {
  /** The page's storage key. */
  readonly key: string
  /** What to ask, in order, from where the last read left off: oldest first, but newest first where `apart`. */
  readonly pages: (
    through: C | null
  ) => ReadonlyArray<P> | Promise<ReadonlyArray<P>>
  /** Whether each page stands alone, as above; absent, each follows the last. */
  readonly apart?: boolean
  readonly ask: (page: P) => Promise<Asked>
  /** Where a read of `page` leaves off. */
  readonly through: (page: P, was: C | null) => C
  /** Home's answer to a page, read as records. */
  readonly answer: z.ZodType<ReadonlyArray<Held>>
  /** Whether the app is in front: a read starts and goes on only then. */
  readonly inFront: () => boolean
  /** Whether another phone's copy takes `record` (the kind's `stays`). */
  readonly takes: (record: Held) => boolean
  /** The ids of the records this phone holds itself. */
  readonly own: () => ReadonlySet<string>
  /** Whether home's `got` holds more than the copy's `held` of the same id; absent, a record never grows. */
  readonly grows?: (held: Held, got: Held) => boolean
  /** Which go first past `maxBytes`: the lowest. */
  readonly order: (record: Held) => number
  readonly maxBytes: number
  readonly storage: () => KeyedStorage | null
  /** The pairing the phone is under now (`./model`'s `Pairing`). */
  readonly pairing: () => Pairing
  /**
   * Calls `listener` when the pairing may have changed, never while it
   * subscribes, and at least once as it stops being read (a read asked as
   * the app starts waits on it); returns the unsubscribe.
   */
  readonly watchPairing: (listener: () => void) => () => void
  /** Reads a kept `through` back; null when it isn't one. */
  readonly readThrough: (value: unknown) => C | null
}

/**
 * `copy` with `page`'s records it lacks added, as above, read through
 * `through`; the same `copy` when nothing moved.
 */
export function withPage<C>(
  copy: Copy<C>,
  page: ReadonlyArray<Held>,
  through: C,
  spec: Pick<
    CopySpec<unknown, C>,
    "takes" | "own" | "grows" | "order" | "maxBytes"
  >
): Copy<C> {
  const own = spec.own()
  const ids = new Set(copy.held.map((r) => r.id))
  const got = new Map(page.map((r) => [r.id, r]))
  const lacking = page.filter((r) => {
    if (ids.has(r.id) || own.has(r.id) || !spec.takes(r)) return false
    ids.add(r.id)
    return true
  })
  // What this phone came to hold itself since is no longer the copy's.
  const others = copy.held.filter((r) => !own.has(r.id))
  const kept = others.map((r) => {
    const now = got.get(r.id)
    return now !== undefined && spec.grows?.(r, now) === true ? now : r
  })
  if (
    lacking.length === 0 &&
    kept.length === copy.held.length &&
    kept.every((r, i) => r === others[i]) &&
    JSON.stringify(through) === JSON.stringify(copy.through)
  )
    return copy
  return {
    held: within([...kept, ...lacking], spec),
    through,
    pairing: copy.pairing,
  }
}

/** `held` with the lowest `order` let go until it fits `maxBytes`, in its order. */
function within(
  held: ReadonlyArray<Held>,
  spec: Pick<CopySpec<unknown, unknown>, "order" | "maxBytes">
): ReadonlyArray<Held> {
  const sizes = held.map((r) => JSON.stringify(r).length + 1)
  let total = sizes.reduce((a, b) => a + b, 0)
  if (total <= spec.maxBytes) return held
  const gone = new Set<number>()
  const oldest = held
    .map((r, i) => ({ i, at: spec.order(r) }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
  for (const { i } of oldest) {
    if (total <= spec.maxBytes) break
    gone.add(i)
    total -= sizes[i] ?? 0
  }
  return held.filter((_, i) => !gone.has(i))
}

export type HomeCopy = {
  /** What home holds that this phone lacks, as last read. */
  readonly held: () => ReadonlyArray<Held>
  readonly subscribe: (listener: () => void) => () => void
  /** Reads from where the last read left off, once at a time, as above. */
  readonly refresh: () => Promise<void>
}

/** A kind's copy, kept under `spec.key`. */
export function homeCopy<P, C>(spec: CopySpec<P, C>): HomeCopy {
  const listeners = createListeners()
  const read = onJson((value): Salvaged<Copy<C>> | null => {
    if (!isRecord(value) || !Array.isArray(value.held)) return null
    const held = value.held.filter(isHeld)
    const pairing = typeof value.pairing === "string" ? value.pairing : null
    return {
      value: { held, through: spec.readThrough(value.through), pairing },
      whole: held.length === value.held.length,
    }
  })
  let copy: Copy<C> | null = null
  const current = (): Copy<C> => {
    copy ??= openKept<Copy<C>>(spec.storage(), spec.key, read, EMPTY_COPY).value
    return copy
  }
  /** The pairing once the link has read it: a read asked as the app starts waits for it. */
  const known = (): Promise<Pairing> =>
    new Promise((resolve) => {
      const now = spec.pairing()
      if (now.kind !== "reading") {
        resolve(now)
        return
      }
      let off: (() => void) | null = null
      let done = false
      const heard = (): void => {
        const then = spec.pairing()
        if (done || then.kind === "reading") return
        done = true
        off?.()
        resolve(then)
      }
      off = spec.watchPairing(heard)
      // It may have been read between the first look and the watch; `heard`
      // then stops the watch itself.
      heard()
    })
  const readPages = async (): Promise<void> => {
    const under = await known()
    if (under.kind !== "paired") return
    // Another pairing's copy is not this one's: the read starts afresh.
    if (current().pairing !== under.id) {
      const fresh: Copy<C> = { held: [], through: null, pairing: under.id }
      writeKept(spec.storage(), spec.key, fresh, read)
      copy = fresh
      listeners.notify()
    }
    const still = (): boolean => {
      const now = spec.pairing()
      return now.kind === "paired" && now.id === under.id
    }
    const asking = spec.pages(current().through)
    const pages = asking instanceof Promise ? await asking : asking
    for (const page of pages) {
      if (!still() || !spec.inFront()) return
      const got = await readHome(
        () => spec.ask(page),
        spec.answer,
        spec.inFront
      )
      if (got.kind !== "read") {
        const isPassable = got.kind === "unreadable" || got.kind === "older"
        if (spec.apart !== true || !isPassable) return
        continue
      }
      // An answer heard after the pairing changed is the old home's.
      if (!still()) return
      const was = current()
      const next = withPage(
        was,
        got.value,
        spec.through(page, was.through),
        spec
      )
      if (next === was) continue
      // Kept in memory even when the page's storage won't take it: the
      // copy is home's, and the next start reads it again.
      writeKept(spec.storage(), spec.key, next, read)
      copy = next
      listeners.notify()
      if (spec.apart !== true) continue
      const held = new Set(next.held.map((r) => r.id))
      if (got.value.some((r) => !held.has(r.id))) return
    }
  }
  let running: Promise<void> | null = null
  // How many asked, and how many a read had begun for: asked while a read
  // runs, the copy reads once more after it.
  let asked = 0
  const refresh = (): Promise<void> => {
    if (!spec.inFront()) return running ?? Promise.resolve()
    asked += 1
    if (running !== null) return running
    const run = async (): Promise<void> => {
      try {
        let answered = 0
        while (answered !== asked) {
          answered = asked
          await readPages()
        }
      } finally {
        running = null
      }
    }
    running = run()
    return running
  }
  const held = (): ReadonlyArray<Held> => {
    const now = spec.pairing()
    if (now.kind === "unpaired") return NONE
    if (now.kind === "paired" && now.id !== current().pairing) return NONE
    return current().held
  }
  const subscribe = (listener: () => void): (() => void) => {
    const unlisten = listeners.add(listener)
    const unwatch = spec.watchPairing(listener)
    return () => {
      unlisten()
      unwatch()
    }
  }
  return { held, subscribe, refresh }
}
