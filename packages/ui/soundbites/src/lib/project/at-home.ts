/**
 * Which of Studio's takes the home this phone is paired with now holds, as
 * www's home link last said (HP1, #4300). A take's own mark (`keptBy`) says
 * a home held it once, not which: a phone paired anew still owes such a take
 * to its new home, and lets none go on the old one's word. Until the link
 * says, none is known held.
 */

import { createListeners } from "@some-ui/core-utils"

/** What the home paired with now holds, and a call whenever that may have moved. */
export type TakesHome = {
  readonly holds: (take: string) => boolean
  readonly subscribe: (listener: () => void) => () => void
}

let holds: (take: string) => boolean = () => false
const listeners = createListeners()

/** The home link says how to read what home holds now, and again on each move. */
export function takesAtHome(next: (take: string) => boolean): void {
  holds = next
  listeners.notify()
}

export const takesHome: TakesHome = {
  holds: (take) => holds(take),
  subscribe: listeners.add,
}
