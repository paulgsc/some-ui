/**
 * Home's copy of a kind on this phone (HOME-STATE HS1, #4050; `./kinds`,
 * `by: "copy"`): what home holds of it that this phone lacks, kept beside
 * the phone's own, so a screen shows home's record and not one phone's. A
 * log's copy is `homeCopy`, a doc's `homeDocs` (C2532); what follows holds
 * for both, but where it names one.
 *
 * - **Only what this phone lacks.** A record the phone holds itself is never
 *   kept twice, and one another phone's copy does not take as its own
 *   (`takes`, the kind's `stays`) is not kept at all, and goes from the copy
 *   once it no longer does. Past `maxBytes` the
 *   oldest (`order`) go from the copy, never from the phone's own record,
 *   whose storage this copy shares: home still holds them; a doc's copy
 *   says it lacks some (`past`). A kind can keep only its newest whole, and a
 *   line of each older one (`shorter`). When what
 *   else the phone keeps has no other room, the whole copy goes
 *   (`./copy-keys`), and the next start reads from the beginning.
 * - **A log is grow-only, by id.** A record is never edited, so the same id
 *   is the same record; one a kind says can grow (`grows`: a sitting still being
 *   played) is replaced by home's fuller one, in its place. What was kept is
 *   never let go for a later answer that lacks it, only for what the phone
 *   came to hold itself or no longer takes (at each read, or at `sweep`): two answers land in
 *   either order to the same copy.
 * - **A doc is home's answer.** Each page read replaces what the copy held
 *   of that page, so a record home no longer holds is gone from it. The
 *   phone's own record follows home's answer (home's version of it, or gone)
 *   only when home held it as it is before the ask went out and it hasn't
 *   changed since (`Copy`'s `over`); one edited or not sent yet is always
 *   the phone's own (`docView`). The phone's own store is never written.
 * - **Records this build can't read are kept as home gave them**, so a
 *   later build reads them without asking home again. The view is the
 *   kind's to read (`./kinds`' reader).
 * - **One read at a time, and only in front.** Asked while a read runs,
 *   the copy reads once more after it, however many asked: every screen
 *   that shows the kind can ask as it opens, and a pull, the app coming
 *   back and a screen opening at once are one read. The app coming back, or a
 *   screen opening, moments after a whole read has it read once more as that
 *   read stops answering, however many came (`watch`, #4572). Each ask goes through
 *   the link's pace (`./pace`, HERD1). With the app in the background a
 *   read doesn't start, and one under way stops before its next ask.
 * - **A page at a time, read as every screen read of home is.** `pages`
 *   says what to ask from where the last read left off; each answer is
 *   read by `readHome` (`./home-read`), the one policy for a read of home,
 *   so this copy classifies no answer itself. Anything but a page `answer`
 *   reads (not paired, away, busy, older, unreadable) ends the read there,
 *   and the next one starts where it ended. Where each page stands alone
 *   (`apart`: one session each, newest first), one home can't give is
 *   passed over, for `pages` to ask again by a later read, and the first a log's
 *   copy has no room for ends the read, since the rest are older.
 * - **How the last read ended** is said to a screen that says why it can't
 *   show everything (`ended`), under the pairing it was read under; one the
 *   app going to the background or a new pairing stopped says nothing. It
 *   also names what home gave of a doc and the copy has no room for
 *   (`lacks`), kept right as each page lands, so a bounded copy is never
 *   counted as all home holds.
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
import type { HomeRead, KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  createListeners,
  isRecord,
  onJson,
  openKept,
  writeKept,
} from "@some-ui/core-utils"
import type { z } from "zod"

import { createFresh, createShown } from "./freshness"
import { readHome } from "./home-read"
import type { Pairing } from "./model"
import type { Asked } from "./while-busy"

/** A record as the copy keeps it: an id, whatever else home gave. */
export type Held = { readonly id: string } & Readonly<Record<string, unknown>>

export const isHeld = (v: unknown): v is Held =>
  isRecord(v) && typeof v.id === "string"

/** The phone's own records by key, each as it is (a digest that moves when it changes). */
export type AsIs = Readonly<Record<string, string>>

/**
 * The copy: what home holds that this phone lacks, where its last read left
 * off (null before one), and the pairing it was read under (null before one).
 */
export type Copy<C> = {
  readonly held: ReadonlyArray<Held>
  /**
   * A doc's alone (a log's is empty): the phone's own records home's answer
   * stands over, by key, each as it was when home was asked. Home gave
   * another version of it (in `held`), or no longer holds it.
   */
  readonly over: AsIs
  /**
   * A doc's alone: home last gave some the copy has no room for. Absent where
   * it has them all. Where its pages are several, it stays said until the
   * copy starts again.
   */
  readonly past?: true
  readonly through: C | null
  readonly pairing: string | null
}

/** The copy before any read. */
export const EMPTY_COPY: Copy<never> = {
  held: [],
  over: {},
  through: null,
  pairing: null,
}

/** What a copy shows when it isn't this pairing's: nothing, the same array each time. */
const NONE: DocCopy = { held: [], over: {} }

/** How a read ends on a phone paired with no home, the same object each time. */
const UNPAIRED: ReadEnd<never> = {
  kind: "unpaired",
  passed: [],
  lacks: [],
}

/** What a doc's view reads of its copy. */
export type DocCopy = Pick<Copy<unknown>, "held" | "over" | "past">

/** What every kind's copy is told, a log's or a doc's. */
type ReadSpec<P, C> = {
  /** The page's storage key. */
  readonly key: string
  /** What to ask, in order, from where the last read left off: oldest first, but newest first where `apart`. Null where home didn't say what there is. */
  readonly pages: (
    through: C | null
  ) => ReadonlyArray<P> | Promise<ReadonlyArray<P> | null>
  /** Whether each page stands alone, as above; absent, each follows the last. */
  readonly apart?: boolean
  readonly ask: (page: P) => Promise<Asked>
  /** Home's answer to a page, read as records; by the page where the answer doesn't name it. */
  readonly answer:
    | z.ZodType<ReadonlyArray<Held>>
    | ((page: P) => z.ZodType<ReadonlyArray<Held>>)
  /**
   * Told each answer whole, before the copy keeps what it takes of it, and
   * the pairing it was read under. It never throws.
   */
  readonly heard?: (answer: ReadonlyArray<Held>, under: string) => Promise<void>
  /** Whether the app is in front: a read starts and goes on only then. */
  readonly inFront: () => boolean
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

/** What of home's answer a copy keeps, and how much. */
type KeepSpec = {
  /** Whether this phone's copy takes `record` (the kind's `stays`). */
  readonly takes: (record: Held) => boolean
  /** Which go first past `maxBytes`: the lowest. */
  readonly order: (record: Held) => number
  readonly maxBytes: number
  /**
   * Past the newest `whole` of them by `order`, `line` of each is kept in its
   * place: what a list says of it, its rest read from home as it is opened. A
   * line's own line is itself. Absent, each is kept as home gave it.
   */
  readonly shorter?: {
    readonly whole: number
    readonly line: (record: Held) => Held
  }
}

/** What a log's copy is told about it. */
export type CopySpec<P, C> = ReadSpec<P, C> &
  KeepSpec & {
    /** Where a read of `page` leaves off. */
    readonly through: (page: P, was: C | null) => C
    /** The ids of the records this phone holds itself. */
    readonly own: () => ReadonlySet<string>
    /**
     * Where a read leaves off once `records` of this phone's own were taken
     * in as they left it (`adopt`), so they aren't asked for; absent, as
     * before.
     */
    readonly adopted?: (records: ReadonlyArray<Held>, was: C | null) => C
    /** Whether home's `got` holds more than the copy's `held` of the same id; absent, a record never grows. */
    readonly grows?: (held: Held, got: Held) => boolean
  }

/** What a doc's copy is told about it. */
export type DocSpec<P> = Omit<
  ReadSpec<P, null>,
  "pages" | "readThrough" | "heard"
> &
  KeepSpec & {
    /** Told each answer, as a log's is, and the `heldAsIs` taken before it was asked for. */
    readonly heard?: (
      answer: ReadonlyArray<Held>,
      under: string,
      heldAsIs: AsIs
    ) => Promise<void>
    /**
     * How the phone's own records leave it for this copy; absent, none do.
     * `asking` is told as each answer is about to be asked for. `which` is
     * asked of each answer, by the `heldAsIs` taken before it was asked for, and names those that leave on it; the copy takes them in as
     * home's, and `gone` lets them go only once it is stored so, under the
     * pairing the answer came under. Neither throws.
     */
    readonly leaves?: {
      readonly asking: () => void
      readonly which: (
        answer: ReadonlyArray<Held>,
        heldAsIs: AsIs
      ) => Promise<ReadonlySet<string>>
      readonly gone: (under: string) => Promise<void>
    }
    /** Every page of the kind: a doc is read whole, each time. */
    readonly pages: ReadonlyArray<P>
    /** The key by which home's record and the phone's own are one. */
    readonly keyOf: (record: Held) => string
    /**
     * What `key` is one version of, where home can keep several: an own
     * record is let go by home only once it lists none of them. Absent, a
     * key is its own.
     */
    readonly versionOf?: (key: string) => string
    /** Whether `page` is where home gives the record under `key`. */
    readonly onPage: (page: P, key: string) => boolean
    /**
     * The phone's own records home has answered that it holds as they are
     * now, by key; null when they can't be read just now, and home is not
     * asked. Taken before each ask, so one sent while home answers never
     * reads as one home let go.
     */
    readonly heldAsIs: () => Promise<AsIs | null>
    /** Whether home's `record` is the phone's own as `asIs` says it is. */
    readonly same: (record: Held, asIs: string) => boolean
  }

/** Of what a log's copy holds, what is still its to: not the phone's own, and taken. */
const stillHeld = (
  held: ReadonlyArray<Held>,
  { own, takes }: Pick<CopySpec<unknown, unknown>, "own" | "takes">
): ReadonlyArray<Held> => {
  const mine = own()
  return held.filter((r) => !mine.has(r.id) && takes(r))
}

/**
 * `copy` with `page`'s records it lacks added, as above, read through
 * `through`; the same `copy` when nothing moved.
 */
export function withPage<C>(
  copy: Copy<C>,
  page: ReadonlyArray<Held>,
  through: C,
  spec: KeepSpec & Pick<CopySpec<unknown, C>, "own" | "grows">
): Copy<C> {
  const own = spec.own()
  const ids = new Set(copy.held.map((r) => r.id))
  const got = new Map(page.map((r) => [r.id, r]))
  const lacking = page.filter((r) => {
    if (ids.has(r.id) || own.has(r.id) || !spec.takes(r)) return false
    ids.add(r.id)
    return true
  })
  const others = stillHeld(copy.held, spec)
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
    over: copy.over,
    through,
    pairing: copy.pairing,
  }
}

/**
 * `copy` with home's `answer` to `page` in place of what it held of that
 * page, as above, where home held `heldAsIs` before it was asked; the same
 * `copy` when nothing moved. An own record home holds as it is is not kept
 * again.
 */
export function withAnswer<P>(
  copy: Copy<null>,
  page: P,
  answer: ReadonlyArray<Held>,
  heldAsIs: AsIs,
  spec: KeepSpec & Pick<DocSpec<P>, "keyOf" | "onPage" | "same" | "versionOf">
): Copy<null> {
  const { keyOf, onPage } = spec
  const given = new Map(answer.map((r) => [keyOf(r), r]))
  const isSame = (key: string): boolean => {
    const record = given.get(key)
    return (
      record !== undefined &&
      Object.hasOwn(heldAsIs, key) &&
      spec.same(record, heldAsIs[key])
    )
  }
  // Of two it takes under one key, home's last alone.
  const taken = new Map(answer.filter(spec.takes).map((r) => [keyOf(r), r]))
  const fresh = new Map([...taken].filter(([key]) => !isSame(key)))
  // Each in the place it had, so an answer that moves nothing changes nothing.
  const placed = copy.held.flatMap((r) => {
    const key = keyOf(r)
    if (!onPage(page, key)) return [r]
    const now = fresh.get(key)
    fresh.delete(key)
    return now === undefined ? [] : [now]
  })
  const all = [...placed, ...fresh.values()]
  const held = within(all, spec)
  const isPast =
    held.length < all.length ||
    (copy.past === true && held.some((r) => !onPage(page, keyOf(r))))
  const stays = new Set(held.map(keyOf))
  const versionOf = spec.versionOf ?? ((key: string): string => key)
  const listed = new Set([...given.keys()].map(versionOf))
  const over = Object.fromEntries([
    ...Object.entries(copy.over).filter(([key]) => !onPage(page, key)),
    ...Object.entries(heldAsIs).filter(
      ([key]) =>
        // Home's other version stands over the phone's only while the copy
        // keeps it: one it doesn't take, or let go for room, leaves the
        // phone's own showing.
        onPage(page, key) &&
        (given.has(key) ? stays.has(key) : !listed.has(versionOf(key)))
    ),
  ])
  const next: Copy<null> = {
    held,
    over,
    through: null,
    pairing: copy.pairing,
    ...(isPast ? { past: true } : {}),
  }
  return JSON.stringify(next) === JSON.stringify(copy) ? copy : next
}

/**
 * What a doc's screen shows: `own`, the phone's records without those home's
 * answer stands over (one whose `asIs` moved since is an edit not sent yet,
 * and stays), and `home`, home's records the phone has none of its own for.
 * `left` says a record is one this phone held and let go: it stays gone
 * from this phone's screens, though home keeps it.
 */
export function docView<T>(
  own: ReadonlyArray<T>,
  copy: DocCopy,
  spec: {
    readonly keyOf: (record: Held) => string
    readonly ownKey: (item: T) => string
    readonly asIs: (item: T) => string
    readonly left: (record: Held) => boolean
  }
): { readonly own: ReadonlyArray<T>; readonly home: ReadonlyArray<Held> } {
  const shown = own.filter(
    (item) => copy.over[spec.ownKey(item)] !== spec.asIs(item)
  )
  const keys = new Set(shown.map(spec.ownKey))
  const mine = new Set(own.map(spec.ownKey))
  return {
    own: shown,
    home: copy.held.filter((record) => {
      const key = spec.keyOf(record)
      return !keys.has(key) && (mine.has(key) || !spec.left(record))
    }),
  }
}

/** `records` with a line in place of each past the newest `whole`, in its order. */
function shortened(
  records: ReadonlyArray<Held>,
  { order, shorter }: Pick<KeepSpec, "order" | "shorter">
): ReadonlyArray<Held> {
  if (shorter === undefined || records.length <= shorter.whole) return records
  const newest = new Set(
    records
      .map((r, i) => ({ i, at: order(r) }))
      .sort((a, b) => b.at - a.at || b.i - a.i)
      .slice(0, shorter.whole)
      .map(({ i }) => i)
  )
  return records.map((r, i) => (newest.has(i) ? r : shorter.line(r)))
}

/** `records`, `shortened`, with the lowest `order` let go until they fit `maxBytes`, in their order. */
function within(
  records: ReadonlyArray<Held>,
  spec: Pick<KeepSpec, "order" | "maxBytes" | "shorter">
): ReadonlyArray<Held> {
  const held = shortened(records, spec)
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

/** How a read of home ended: as `readHome` says it, and each page passed over (`apart`). */
export type ReadEnd<P> = {
  readonly kind: HomeRead<never>["kind"]
  readonly passed: ReadonlyArray<{
    readonly page: P
    readonly kind: "older" | "unreadable"
  }>
  /**
   * The keys (`keyOf`) of the records home last gave of a doc's pages that
   * the copy has no room for, and the phone didn't hold as they are; none of
   * a log.
   */
  readonly lacks: ReadonlyArray<string>
}

export type HomeCopy<P = unknown> = {
  /** What home holds that this phone lacks, as last read. */
  readonly held: () => ReadonlyArray<Held>
  readonly subscribe: (listener: () => void) => () => void
  /** Reads from where the last read left off, once at a time, as above. */
  readonly refresh: () => Promise<void>
  /**
   * Reads as a screen shows it and each time the app comes back to the front,
   * until the returned stop; moments after a whole read, once that read stops
   * answering (`./freshness`, #4572). `onLook` is told as each goes.
   */
  readonly watch: (onLook?: () => void) => () => void
  /** How much longer the last read answers a screen that shows again, in ms; 0 when home is to be asked, or a read is out. */
  readonly freshFor: () => number
  /**
   * `refresh`, and whether home gave every page of a read begun since this was
   * asked: not from the background, where none is begun, though `ended` still
   * says how the last one did.
   */
  readonly readNow: () => Promise<boolean>
  /**
   * Lets go now, on the phone's storage too, of `ids`, and of what the copy
   * holds that this phone came to hold itself or no longer takes. False
   * where the storage won't take that: the copy stays as it was, and the
   * next page home answers tries again for all but `ids`.
   */
  readonly sweep: (ids: ReadonlySet<string>) => boolean
  /** How the last read ended, the same object until it differs; null before one. */
  readonly ended: () => ReadEnd<P> | null
  /**
   * Takes in `records`, this phone's own that home holds under the pairing
   * held now and that are leaving it, within its bytes, as a read of them
   * would. Nothing while no home is known.
   */
  readonly adopt: (records: ReadonlyArray<Held>) => void
}

/** A doc's copy: a log's, and what home's answer stands over. */
export type HomeDocs<P = unknown> = Omit<
  HomeCopy<P>,
  "held" | "sweep" | "adopt"
> & {
  readonly docs: () => DocCopy
}

/** A log's copy, kept under `spec.key`. */
export function homeCopy<P, C>(spec: CopySpec<P, C>): HomeCopy<P> {
  const { shown, change, take, ...copy } = copyOf(
    { ...spec, endsFull: spec.apart === true },
    (page): Landing<C> =>
      (was, answer) =>
        withPage(was, answer, spec.through(page, was.through), spec)
  )
  const sweep = (ids: ReadonlySet<string>): boolean =>
    change((was) => {
      const held = stillHeld(was.held, spec).filter((r) => !ids.has(r.id))
      return held.length === was.held.length ? was : { ...was, held }
    })
  const adopt = (records: ReadonlyArray<Held>): void => {
    const leaving = new Set(records.map(({ id }) => id))
    const own = (): ReadonlySet<string> =>
      new Set([...spec.own()].filter((id) => !leaving.has(id)))
    take((was) => {
      const through = spec.adopted?.(records, was.through) ?? was.through
      return {
        ...withPage(was, records, was.through, { ...spec, own }),
        through,
      }
    })
  }
  return { held: () => shown().held, sweep, adopt, ...copy }
}

/** A doc's copy, kept under `spec.key`. */
export function homeDocs<P>(spec: DocSpec<P>): HomeDocs<P> {
  const { heard, leaves, ...rest } = spec
  // One read runs at a time, so these are of the answer being heard.
  let before: AsIs = {}
  let leaving: ReadonlySet<string> = new Set()
  const {
    shown,
    change: _change,
    take: _take,
    ...copy
  } = copyOf<P, null>(
    {
      ...rest,
      heard: async (answer, under): Promise<void> => {
        await heard?.(answer, under, before)
        leaving = (await leaves?.which(answer, before)) ?? new Set()
      },
      ...(leaves === undefined
        ? {}
        : {
            landed: async (under): Promise<void> => {
              if (leaving.size > 0) await leaves.gone(under)
            },
          }),
      pages: () => spec.pages,
      readThrough: () => null,
      endsFull: false,
      gives: (answer) =>
        answer
          .filter(spec.takes)
          .map(spec.keyOf)
          .filter((key) => !Object.hasOwn(before, key)),
    },
    async (page) => {
      const heldAsIs = await spec.heldAsIs()
      before = heldAsIs ?? {}
      leaves?.asking()
      return heldAsIs === null
        ? null
        : (was, answer): Copy<null> =>
            withAnswer(
              was,
              page,
              answer,
              // What leaves on this answer is home's from here on.
              Object.fromEntries(
                Object.entries(heldAsIs).filter(([key]) => !leaving.has(key))
              ),
              spec
            )
    }
  )
  return { docs: shown, ...copy }
}

/** `value`'s string entries; none when it is no record. */
const stringsIn = (value: unknown): AsIs =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string"
        )
      )
    : {}

/** How an answer lands on the copy. */
type Landing<C> = (was: Copy<C>, answer: ReadonlyArray<Held>) => Copy<C>

/**
 * The one runtime of both: what is kept, one read at a time, in front and
 * under one pairing. `landing` is asked before each ask how its answer lands
 * on the copy; null ends the read there.
 */
function copyOf<P, C>(
  spec: ReadSpec<P, C> & {
    /** Whether the first record the copy has no room for ends the read. */
    readonly endsFull: boolean
    /** The keys (`keyOf`) a copy with room keeps of `answer`, for `lacks`; absent, a log's. */
    readonly gives?: (answer: ReadonlyArray<Held>) => ReadonlyArray<string>
    readonly keyOf?: (record: Held) => string
    /** Told once an answer has landed on the copy and the storage holds it so. */
    readonly landed?: (under: string) => Promise<void>
  },
  landing: (page: P) => Landing<C> | Promise<Landing<C> | null>
): Pick<
  HomeCopy<P>,
  "subscribe" | "refresh" | "watch" | "freshFor" | "readNow" | "ended"
> & {
  readonly shown: () => DocCopy
  /** Keeps `next` of the copy in its place; false, changing nothing, where the storage won't take it. */
  readonly change: (next: (was: Copy<C>) => Copy<C>) => boolean
  /** The same under the pairing held now, and kept in memory though the storage won't take it: home holds what it takes in. */
  readonly take: (next: (was: Copy<C>) => Copy<C>) => void
} {
  const listeners = createListeners()
  const read = onJson((value): Salvaged<Copy<C>> | null => {
    if (!isRecord(value) || !Array.isArray(value.held)) return null
    const held = value.held.filter(isHeld)
    const pairing = typeof value.pairing === "string" ? value.pairing : null
    return {
      value: {
        held,
        over: stringsIn(value.over),
        through: spec.readThrough(value.through),
        pairing,
        ...(value.past === true ? { past: true } : {}),
      },
      whole: held.length === value.held.length,
    }
  })
  let copy: Copy<C> | null = null
  const current = (): Copy<C> => {
    copy ??= openKept<Copy<C>>(spec.storage(), spec.key, read, EMPTY_COPY).value
    return copy
  }
  // Whether the storage holds the copy as it is: one it refused is offered
  // again at the next page home answers, so what left the copy leaves the storage too.
  let stored = true
  const store = (next: Copy<C>): boolean => {
    stored = writeKept(spec.storage(), spec.key, next, read)
    return stored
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
  let last: { readonly under: string; readonly end: ReadEnd<P> } | null = null
  const noteEnd = (under: string, end: ReadEnd<P>): void => {
    if (JSON.stringify(last) === JSON.stringify({ under, end })) return
    last = { under, end }
    listeners.notify()
  }
  // What each page last gave, under the copy's pairing.
  const given = new Map<P, ReadonlyArray<string>>()
  const lacking = (): ReadonlyArray<string> => {
    const { gives, keyOf } = spec
    if (gives === undefined || keyOf === undefined) return []
    const holds = new Set(current().held.map(keyOf))
    return [...given.values()].flat().filter((key) => !holds.has(key))
  }
  /** Whether home gave every page. */
  const readPages = async (): Promise<boolean> => {
    const under = await known()
    if (under.kind !== "paired") return false
    // Another pairing's copy is not this one's: the read starts afresh.
    if (current().pairing !== under.id) {
      const fresh: Copy<C> = { ...EMPTY_COPY, pairing: under.id }
      store(fresh)
      copy = fresh
      given.clear()
      listeners.notify()
    }
    const still = (): boolean => {
      const now = spec.pairing()
      return now.kind === "paired" && now.id === under.id
    }
    const asking = spec.pages(current().through)
    const pages = asking instanceof Promise ? await asking : asking
    if (pages === null) return false
    const passed: Array<ReadEnd<P>["passed"][number]> = []
    for (const page of pages) {
      if (!still() || !spec.inFront()) return false
      const lands = landing(page)
      const land = lands instanceof Promise ? await lands : lands
      if (land === null || !still() || !spec.inFront()) return false
      const got = await readHome(
        () => spec.ask(page),
        typeof spec.answer === "function" ? spec.answer(page) : spec.answer,
        spec.inFront
      )
      // An answer heard after the pairing changed is the old home's.
      if (!still()) return false
      if (got.kind !== "read") {
        const isPassable = got.kind === "unreadable" || got.kind === "older"
        if (spec.apart === true && isPassable) {
          passed.push({ page, kind: got.kind })
          continue
        }
        // Stopped by the app going to the background, not by home.
        if (spec.inFront())
          noteEnd(under.id, { kind: got.kind, passed, lacks: lacking() })
        return false
      }
      if (spec.heard !== undefined) {
        await spec.heard(got.value, under.id)
        if (!still()) return false
      }
      if (spec.gives !== undefined) given.set(page, spec.gives(got.value))
      const was = current()
      const next = land(was, got.value)
      if (next !== was || !stored) {
        // Kept in memory even when the page's storage won't take it: the
        // copy is home's, and the next start reads it again.
        store(next)
        copy = next
      }
      if (stored && spec.landed !== undefined) await spec.landed(under.id)
      // What it let go for room is said with the copy, not once every page
      // is read: the read may stop here.
      if (last?.under === under.id)
        noteEnd(under.id, { ...last.end, lacks: lacking() })
      if (next === was) continue
      listeners.notify()
      if (!spec.endsFull) continue
      const held = new Set(next.held.map((r) => r.id))
      if (got.value.some((r) => !held.has(r.id))) break
    }
    noteEnd(under.id, { kind: "read", passed, lacks: lacking() })
    return passed.length === 0
  }
  const fresh = createFresh(spec)
  let running: Promise<boolean> | null = null
  // How many asked, and how many a read had begun for: asked while a read
  // runs, the copy reads once more after it.
  let asked = 0
  const readNow = async (): Promise<boolean> => {
    // Nothing is asked from the background: a read under way began before this.
    if (!spec.inFront()) {
      await running
      return false
    }
    asked += 1
    if (running !== null) return running
    const run = async (): Promise<boolean> => {
      try {
        let answered = 0
        let isGiven = false
        while (answered !== asked) {
          answered = asked
          isGiven = await readPages()
          // The copy is the pairing's it was read under.
          fresh.ended(isGiven, current().pairing)
        }
        return isGiven
      } finally {
        running = null
      }
    }
    running = run()
    return running
  }
  const refresh = async (): Promise<void> => {
    await readNow()
  }
  let looking: Promise<void> | null = null
  /**
   * Joins the read under way, if any, since a screen showing again changed
   * nothing here, and reads after it where it wasn't whole.
   */
  const look = (): Promise<void> => {
    const one = async (): Promise<void> => {
      try {
        await running
      } finally {
        // One that shows while the read below is out waits for its end too.
        looking = null
      }
      if (fresh.left() === 0) await refresh()
    }
    looking ??= one()
    return looking
  }
  /** None while a read is out: what it finds may be older than what moved since. */
  const freshFor = (): number => (running === null ? fresh.left() : 0)
  const watch = createShown(look, freshFor, { isOut: () => running !== null })
  const shown = (): DocCopy => {
    const now = spec.pairing()
    if (now.kind === "unpaired") return NONE
    if (now.kind === "paired" && now.id !== current().pairing) return NONE
    return current()
  }
  const ended = (): ReadEnd<P> | null => {
    const now = spec.pairing()
    if (now.kind === "unpaired") return UNPAIRED
    return now.kind === "paired" && now.id === last?.under ? last.end : null
  }
  const subscribe = (listener: () => void): (() => void) => {
    const unlisten = listeners.add(listener)
    const unwatch = spec.watchPairing(listener)
    return () => {
      unlisten()
      unwatch()
    }
  }
  const change = (next: (was: Copy<C>) => Copy<C>): boolean => {
    const was = current()
    const now = next(was)
    if (now === was && stored) return true
    if (!store(now)) return false
    copy = now
    if (now !== was) listeners.notify()
    return true
  }
  const take = (make: (was: Copy<C>) => Copy<C>): void => {
    const now = spec.pairing()
    if (now.kind !== "paired") return
    const was = current()
    const next = make(
      was.pairing === now.id ? was : { ...EMPTY_COPY, pairing: now.id }
    )
    store(next)
    copy = next
    listeners.notify()
  }
  return {
    shown,
    change,
    take,
    subscribe,
    refresh,
    watch,
    freshFor,
    readNow,
    ended,
  }
}
