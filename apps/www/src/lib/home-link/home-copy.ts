/**
 * Home's copy of a kind on this phone (HOME-STATE HS1, #4050; `./kinds`,
 * `by: "copy"`): what home holds of it that this phone lacks, kept beside
 * the phone's own, so a screen shows home's record and not one phone's.
 *
 * - **Only what this phone lacks.** A record the phone holds itself is never
 *   kept twice, and one another phone's copy does not take as its own
 *   (`takes`, the kind's `stays`) is not kept at all. Past `maxBytes` the
 *   oldest (`order`) go from the copy, never from the phone's own record,
 *   whose storage this copy shares: home still holds them.
 * - **Grow-only, by id.** A record is never edited, so the same id is the
 *   same record, and what was kept is never let go for a later answer that
 *   lacks it: two answers land in either order to the same copy.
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
 *   and the next one starts where it ended.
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
import type { Asked } from "./while-busy"

/** A record as the copy keeps it: an id, whatever else home gave. */
export type Held = { readonly id: string } & Readonly<Record<string, unknown>>

export const isHeld = (v: unknown): v is Held =>
  isRecord(v) && typeof v.id === "string"

/** The copy: what home holds that this phone lacks, and where its last read left off (null before one). */
export type Copy<C> = {
  readonly held: ReadonlyArray<Held>
  readonly through: C | null
}

/** The copy before any read. */
export const EMPTY_COPY: Copy<never> = { held: [], through: null }

/** What a kind's copy is told about it. */
export type CopySpec<P, C> = {
  /** The page's storage key. */
  readonly key: string
  /** What to ask, oldest first, from where the last read left off. */
  readonly pages: (through: C | null) => ReadonlyArray<P>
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
  /** Which go first past `maxBytes`: the lowest. */
  readonly order: (record: Held) => number
  readonly maxBytes: number
  readonly storage: () => KeyedStorage | null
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
  spec: Pick<CopySpec<unknown, C>, "takes" | "own" | "order" | "maxBytes">
): Copy<C> {
  const own = spec.own()
  const ids = new Set(copy.held.map((r) => r.id))
  const lacking = page.filter((r) => {
    if (ids.has(r.id) || own.has(r.id) || !spec.takes(r)) return false
    ids.add(r.id)
    return true
  })
  // What this phone came to hold itself since is no longer the copy's.
  const kept = copy.held.filter((r) => !own.has(r.id))
  if (
    lacking.length === 0 &&
    kept.length === copy.held.length &&
    JSON.stringify(through) === JSON.stringify(copy.through)
  )
    return copy
  return { held: within([...kept, ...lacking], spec), through }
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
    return {
      value: { held, through: spec.readThrough(value.through) },
      whole: held.length === value.held.length,
    }
  })
  let copy: Copy<C> | null = null
  const current = (): Copy<C> => {
    copy ??= openKept<Copy<C>>(spec.storage(), spec.key, read, EMPTY_COPY).value
    return copy
  }
  const readPages = async (): Promise<void> => {
    for (const page of spec.pages(current().through)) {
      if (!spec.inFront()) return
      const got = await readHome(
        () => spec.ask(page),
        spec.answer,
        spec.inFront
      )
      if (got.kind !== "read") return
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
  return {
    held: () => current().held,
    subscribe: listeners.add,
    refresh,
  }
}
