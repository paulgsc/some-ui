/**
 * What this device wouldn't keep, or is about to let go of, for the shell to
 * say (#2122). It hears `reportNotKept` from any store, in the app or a
 * package, from the moment this module loads, and `tellAtLimit` from a list
 * about to drop its oldest. `components/not-kept-notice` shows
 * each on whatever screen is open until the person closes it. One line a
 * thing: the same one refused again is said again.
 */
import { createListeners } from "@some-ui/core-utils"
import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"

import type { AtLimit } from "./words"

/** A thing the shell says: not kept, or a list with no room left. */
type Said = NotKept | AtLimit

const listeners = createListeners()
let said: ReadonlyArray<Said> = []

const say = (next: ReadonlyArray<Said>): void => {
  said = next
  listeners.notify()
}

const add = (thing: Said): void => {
  if (!said.includes(thing)) say([...said, thing])
}
onNotKept(add)

const toldAtLimit = new Set<AtLimit>()

/**
 * `list` is about to drop its oldest: told before one goes, and once until the app is opened again, since a full list stays full (C2821).
 */
export function tellAtLimit(list: AtLimit): void {
  if (toldAtLimit.has(list)) return
  toldAtLimit.add(list)
  add(list)
}

/** What is said now, the first told first; the same array until it changes. */
export const notKeptSaid = {
  getSnapshot: (): ReadonlyArray<Said> => said,
  subscribe: listeners.add,
}

/** The person closed it. */
export const closeNotKept = (thing: Said): void =>
  say(said.filter((each) => each !== thing))
