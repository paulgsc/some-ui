/**
 * What this device wouldn't keep, for the shell to say (#2122): it hears
 * `reportNotKept` from any store, in the app or a package, from the moment
 * this module loads, and `components/not-kept-notice` shows each on whatever
 * screen is open until the person closes it. One line a thing: the same one
 * refused again is said again.
 */
import { createListeners } from "@some-ui/core-utils"
import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"

const listeners = createListeners()
let said: ReadonlyArray<NotKept> = []

const say = (next: ReadonlyArray<NotKept>): void => {
  said = next
  listeners.notify()
}

onNotKept((thing) => {
  if (!said.includes(thing)) say([...said, thing])
})

/** What is said now, the first told first; the same array until it changes. */
export const notKeptSaid = {
  getSnapshot: (): ReadonlyArray<NotKept> => said,
  subscribe: listeners.add,
}

/** The person closed it. */
export const closeNotKept = (thing: NotKept): void =>
  say(said.filter((each) => each !== thing))
