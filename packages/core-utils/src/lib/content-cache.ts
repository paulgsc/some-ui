/**
 * Making room at a cap with only what home holds, and the caps of the
 * exercise content a phone keeps (#3983, call C2415).
 *
 * **One rule.** At its cap, a store makes room for what comes in by letting
 * go the oldest of what it keeps that home holds (`makesRoomFor`); while
 * home holds too few, nothing goes and what comes in is refused. Records
 * (a take's audio, a note) and content (a word set) leave the phone by it
 * alike: nothing leaves before home has it (HF5, #2180; RM1 in www's
 * `lib/takes-desk/runtime.ts`).
 *
 * **Exercise content is a cache, not the record.** Content the app is given
 * to practise on (a routine's word set) is first in, first out at its kind's
 * cap; the record is what the owner makes of it (sessions, recordings,
 * reflections, counts, pace, telemetry), and none of that goes with it
 * (C2415, the owner's; C2416). Every kind of it the phone keeps is
 * a member of `ContentKind`, and the compiler holds each to a cap in
 * `CONTENT_CACHES`: a store reads its cap only through its kind, so a new
 * kind is a new member here, never a constant of its own.
 */

/** Every kind of generated exercise content a phone keeps. */
export type ContentKind = "wordSets" | "readings" | "quickfireSets"

export type ContentCache = {
  /** The most the phone keeps; past it, the oldest home holds leaves. */
  readonly cap: number
}

/**
 * Each kind's cap (policy, CLAUDE.md "Policy limits move with the story").
 * Word sets: 50, the owner's, so the phone still has cards away from home
 * (#3983). Readings: 2 weeks of Rust Rounds' chapters (#4156), the week
 * open now and the one before, about 25 KB each. They come from where they are published, never from home, so any of
 * them can be fetched again and none waits on home to leave. Quickfire's
 * sets: 40, a week of a round a day in each of its languages and more
 * (#4471, #4696), so none open now leaves for another; home holds every one,
 * since it gave them.
 */
export const CONTENT_CACHES = {
  wordSets: { cap: 50 },
  readings: { cap: 2 },
  quickfireSets: { cap: 40 },
} as const satisfies Readonly<Record<ContentKind, ContentCache>>

/** How many of `items` go for `incoming` more to fit under `max`: one out for one in at most. */
const overBy = (kept: number, max: number, incoming: number): number =>
  Math.max(0, Math.min(incoming, kept + incoming - max))

/**
 * Of `items`, those next in line to leave were `incoming` more to come under
 * `max`: the oldest by `at` of those home holds (`held`), fewer where home
 * holds fewer. An `at` that is not a number (a date that didn't parse) counts
 * as oldest.
 */
export function nextToLeave<T>(
  items: ReadonlyArray<T>,
  max: number,
  incoming: number,
  held: (item: T) => boolean,
  at: (item: T) => number
): Array<T> {
  const over = overBy(items.length, max, incoming)
  if (over === 0) return []
  const age = (item: T): number => {
    const when = at(item)
    return Number.isNaN(when) ? Number.NEGATIVE_INFINITY : when
  }
  return items
    .filter(held)
    .map((item) => ({ item, when: age(item) }))
    .sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0))
    .slice(0, over)
    .map(({ item }) => item)
}

/**
 * What `items` lets go to take `incoming` more under `max`: those
 * `nextToLeave` names, as few as make room; empty while there
 * is room, and null when home holds too few to make it. Never one home
 * lacks. Past `max` already (an older, looser bound), it is one out for one
 * in, never a catch-up.
 */
export function makesRoomFor<T>(
  items: ReadonlyArray<T>,
  max: number,
  incoming: number,
  held: (item: T) => boolean,
  at: (item: T) => number
): Array<T> | null {
  const leaving = nextToLeave(items, max, incoming, held, at)
  return leaving.length === overBy(items.length, max, incoming) ? leaving : null
}

/** `makesRoomFor` under the cap of the content `kind`. */
export const contentRoomFor = <T>(
  kind: ContentKind,
  items: ReadonlyArray<T>,
  incoming: number,
  held: (item: T) => boolean,
  at: (item: T) => number
): Array<T> | null =>
  makesRoomFor(items, CONTENT_CACHES[kind].cap, incoming, held, at)
