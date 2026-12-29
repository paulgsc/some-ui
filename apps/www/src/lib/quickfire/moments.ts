/**
 * The moments of the picks home doesn't hold yet (QF2, #4471). A card's last
 * pick stands by its moment, here, at home and on every phone, so each has to
 * come after the one before, though clocks differ; and home refuses one more
 * than five minutes ahead of its own clock.
 *
 * So an unsent pick is never later than it need be: this phone's clock now, or
 * just past home's last pick on its card. One made while this phone's clock
 * ran fast is brought back to that once the clock is right, its card's order
 * kept; left as it was, it would be refused, and hold back every later pick.
 * A card with none over a minute past it is left: home takes it, and a pick moved on
 * past another phone's (`momentsAfter`) isn't brought back onto it.
 */
import type { QuickfirePick } from "@some-ui/interview-week"
import { reasonRef } from "@some-ui/interview-week"

import { pickId } from "./store"

const LATE_MS = 60_000

const at = (pick: QuickfirePick): number => Date.parse(pick.at)
const on = (
  picks: ReadonlyArray<QuickfirePick>,
  ref: string
): ReadonlyArray<QuickfirePick> =>
  picks.filter(({ set, card }) => reasonRef(set, card) === ref)

/** The latest a card's first unsent pick need be: now, or just past `home`'s last. */
const latest = (home: ReadonlyArray<QuickfirePick>, now: number): number =>
  Math.max(now, ...home.map((pick) => at(pick) + 1))

/** The new moments of `unsent` on each card where one is over a minute later than it need be, by name. */
export function lateMoments(
  unsent: ReadonlyArray<QuickfirePick>,
  home: ReadonlyArray<QuickfirePick>,
  now: number
): ReadonlyMap<string, string> {
  const moved = new Map<string, string>()
  const refs = new Set(unsent.map(({ set, card }) => reasonRef(set, card)))
  for (const ref of refs) {
    const first = latest(on(home, ref), now)
    const own = [...on(unsent, ref)].sort((a, b) => at(a) - at(b))
    // One that is late brings back every one on its card past its place, or
    // it would land before one left where it was.
    if (!own.some((pick, i) => at(pick) > first + i + LATE_MS)) continue
    for (const [i, pick] of own.entries())
      if (at(pick) > first + i)
        moved.set(pickId(pick), new Date(first + i).toISOString())
  }
  return moved
}

/**
 * The new moments once home has another pick at the very instant of `taken`:
 * it goes a millisecond on, and each later one on its card past the one before.
 */
export function momentsAfter(
  unsent: ReadonlyArray<QuickfirePick>,
  taken: QuickfirePick
): ReadonlyMap<string, string> {
  const moved = new Map<string, string>()
  let last = at(taken)
  const later = on(unsent, reasonRef(taken.set, taken.card))
    .filter((pick) => at(pick) >= at(taken))
    .sort((a, b) => at(a) - at(b))
  for (const pick of later) {
    if (at(pick) > last) break
    last += 1
    moved.set(pickId(pick), new Date(last).toISOString())
  }
  return moved
}

/** The moment of a pick made now on the card `ref`: after every pick on it. */
export const nextMoment = (
  picks: ReadonlyArray<QuickfirePick>,
  ref: string,
  now: number
): string => new Date(latest(on(picks, ref), now)).toISOString()
