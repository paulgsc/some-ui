/**
 * Two sends of one week, joined (#4049): the draft home holds, which another
 * phone may have sent, and this phone's. Home keeps one draft of a week and
 * each send replaces it whole, so a phone that sent only what it holds would
 * drop what another said. Every kind of week joins its own fields
 * (`@some-ui/rust-rounds`' `lib/week-play/join`, the interview week's
 * `lib/interview-week/spec` in apps/www) by the two rules here. Pure.
 *
 * - **Nothing either side answers is dropped.** An item only one side has a
 *   take for keeps it.
 * - **The take recorded last stands** where both have one, home's at the same
 *   moment. The rule reads only the takes, never whose they are, so two
 *   phones joining the same two sends make the same one, and stop.
 */

/** A take as a week's send names it. */
type TakeNamed = { readonly take: string; readonly recordedAt: string }

/** Whether `a` was recorded after `b`. */
export const recordedAfter = (
  a: Pick<TakeNamed, "recordedAt">,
  b: Pick<TakeNamed, "recordedAt">
): boolean => Date.parse(a.recordedAt) > Date.parse(b.recordedAt)

/**
 * Each item `home` or `mine` has a take for, by `keyOf`, with the take that
 * stands; in no order of its own. The same take on both sides keeps what
 * either says of it (an answer's rung).
 */
export function joinTakes<T extends TakeNamed>(
  home: ReadonlyArray<T>,
  mine: ReadonlyArray<T>,
  keyOf: (item: T) => string
): ReadonlyArray<T> {
  const joined = new Map(home.map((each) => [keyOf(each), each]))
  for (const each of mine) {
    const theirs = joined.get(keyOf(each))
    if (theirs === undefined || recordedAfter(each, theirs)) {
      joined.set(keyOf(each), each)
    } else if (theirs.take === each.take) {
      joined.set(keyOf(each), { ...each, ...theirs })
    }
  }
  return [...joined.values()]
}

/**
 * The moment a joined send is made at: just after both sends it joins, since
 * home keeps only a send later than the draft it holds, and a send is named
 * by its moment, so another body never goes under one already used.
 */
export const justAfter = (a: string, b: string): string =>
  new Date(Math.max(Date.parse(a), Date.parse(b)) + 1).toISOString()
