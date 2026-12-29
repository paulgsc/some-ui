/**
 * The moments of the picks home wouldn't take as they were (QF2, #4471). A
 * card's last pick stands by its moment, here, at home and on every phone, so
 * a new one has to keep the card's order.
 *
 * A pick is moved only on home's answer that it doesn't hold it, and never on
 * a guess: one whose answer was lost may be there already, and moved it would
 * be a second pick, before or after ones it wasn't.
 */
import type { QuickfirePick } from "@some-ui/interview-week"
import { reasonRef } from "@some-ui/interview-week"

import { pickId } from "./store"

const at = (pick: QuickfirePick): number => Date.parse(pick.at)

/** The picks on `pick`'s card, in the order made. */
const onItsCard = (
  picks: ReadonlyArray<QuickfirePick>,
  pick: QuickfirePick
): ReadonlyArray<QuickfirePick> => {
  const ref = reasonRef(pick.set, pick.card)
  return picks
    .filter(({ set, card }) => reasonRef(set, card) === ref)
    .sort((a, b) => at(a) - at(b))
}

/**
 * The new moments once home refused `ahead` (`422`), as it does a pick more
 * than five minutes past its clock: made while this phone's ran fast. It and
 * every later one on its card, which home can't hold either, come back to
 * `now`, or just past the pick before them, here or at `home`. None while this
 * phone's clock is still as fast: they wait, and are offered again.
 */
export function broughtBack(
  unsent: ReadonlyArray<QuickfirePick>,
  home: ReadonlyArray<QuickfirePick>,
  ahead: QuickfirePick,
  now: number
): ReadonlyMap<string, string> {
  const moved = new Map<string, string>()
  const own = onItsCard(unsent, ahead)
  const before = [
    ...onItsCard(home, ahead),
    ...own.filter((pick) => at(pick) < at(ahead)),
  ]
  let next = Math.max(now, ...before.map((pick) => at(pick) + 1))
  for (const pick of own.filter((each) => at(each) >= at(ahead))) {
    const to = Math.min(at(pick), next)
    if (to < at(pick)) moved.set(pickId(pick), new Date(to).toISOString())
    next = Math.max(next, to + 1)
  }
  return moved
}

/**
 * The new moments once home has another pick at the very instant of `taken`
 * (`409`): it goes a millisecond on, and each later one on its card past the
 * one before.
 */
export function movedOn(
  unsent: ReadonlyArray<QuickfirePick>,
  taken: QuickfirePick
): ReadonlyMap<string, string> {
  const moved = new Map<string, string>()
  let last = at(taken)
  for (const pick of onItsCard(unsent, taken)) {
    if (at(pick) < at(taken)) continue
    if (at(pick) > last) break
    last += 1
    moved.set(pickId(pick), new Date(last).toISOString())
  }
  return moved
}
