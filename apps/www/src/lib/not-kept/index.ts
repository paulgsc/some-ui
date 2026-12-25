/**
 * What this device wouldn't keep, for the shell to say (#2122): it hears
 * `reportNotKept` from any store, in the app or a package, from the moment
 * this module loads, and `components/not-kept-notice` shows each on whatever
 * screen is open until the person closes it. One line a thing: the same one
 * refused again is said again.
 */
import { createListeners } from "@some-ui/core-utils"
import type { NotKept, NotKeptWhy } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"

const listeners = createListeners()
/** One thing said, and why it wasn't kept. */
type Said = { readonly thing: NotKept; readonly why: NotKeptWhy }

let said: ReadonlyArray<Said> = []

const say = (next: ReadonlyArray<Said>): void => {
  said = next
  listeners.notify()
}

onNotKept((thing, why) => {
  // Said already: only why may have changed since.
  const at = said.find((each) => each.thing === thing)
  if (at === undefined) say([...said, { thing, why }])
  else if (at.why !== why)
    say(said.map((each) => (each === at ? { thing, why } : each)))
})

/** What is said now, the first told first; the same array until it changes. */
export const notKeptSaid = {
  getSnapshot: (): ReadonlyArray<Said> => said,
  subscribe: listeners.add,
}

/** The person closed it. */
export const closeNotKept = (thing: NotKept): void =>
  say(said.filter((each) => each.thing !== thing))
