/**
 * What this device wouldn't keep, for the shell to say (#2122): it hears
 * `reportNotKept` from any store, in the app or a package, from the moment
 * this module loads, and `components/not-kept-notice` shows each on whatever
 * screen is open until the person closes it. One line a thing: the same one
 * refused again is said again.
 *
 * A take is said until it is read: the ones not closed are noted on this
 * device, and the next start says them again, as lost, since what held one
 * went with the app (#4224). Where storage refuses that note too, only the
 * notice on screen says it.
 */
import {
  createListeners,
  isRecord,
  jsonOf,
  localStorageOrNull,
  writeText,
} from "@some-ui/core-utils"
import type { NotKept, NotKeptWhy } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { heldTakes, letHeldGo } from "@some-ui/voice-capture"

import { takeScreenOf } from "./words"

/** The takes not kept that nobody has closed the notice of. */
export const TAKES_UNREAD_KEY = "some-ui.takes-not-kept.v1"

const listeners = createListeners()
/** One thing said, and why it wasn't kept. */
type Said = { readonly thing: NotKept; readonly why: NotKeptWhy }

/** Notes the takes said now, for the next start; none leaves no key. */
function note(takes: ReadonlyArray<Said>): void {
  try {
    const storage = localStorageOrNull()
    if (takes.length > 0)
      writeText(storage, TAKES_UNREAD_KEY, JSON.stringify(takes))
    else storage?.removeItem(TAKES_UNREAD_KEY)
  } catch {
    // Ignored: the notice on screen says it; only a later start doesn't.
  }
}

/** The takes a start before this one said, and nobody closed. */
function unread(): ReadonlyArray<Said> {
  try {
    const noted = jsonOf(localStorageOrNull()?.getItem(TAKES_UNREAD_KEY) ?? "")
    if (!Array.isArray(noted)) return []
    return noted.flatMap((each: unknown): ReadonlyArray<Said> => {
      if (!isRecord(each)) return []
      const { thing, why } = each
      const screen = typeof thing === "string" ? takeScreenOf(thing) : null
      return screen !== null && (why === "full" || why === "failed")
        ? [{ thing: `take:${screen}`, why }]
        : []
    })
  } catch {
    // Ignored: unreadable, there is nothing to say of it.
    return []
  }
}

let said: ReadonlyArray<Said> = unread()

const say = (next: ReadonlyArray<Said>): void => {
  said = next
  const held = heldTakes.getSnapshot()
  note(
    next.filter(({ thing }) => {
      const screen = takeScreenOf(thing)
      return screen !== null && held.get(screen)?.at !== "kept"
    })
  )
  listeners.notify()
}

onNotKept((thing, why) => {
  // Said already: only why may have changed since.
  const at = said.find((each) => each.thing === thing)
  if (at === undefined) say([...said, { thing, why }])
  else if (at.why !== why)
    say(said.map((each) => (each === at ? { thing, why } : each)))
})

let heldBefore = heldTakes.getSnapshot()
heldTakes.subscribe(() => {
  const before = heldBefore
  const now = heldTakes.getSnapshot()
  heldBefore = now
  // Closed, or said again: nothing is left to say of it.
  say(
    said.filter(({ thing }) => {
      const screen = takeScreenOf(thing)
      return screen === null || !before.has(screen) || now.has(screen)
    })
  )
})

/** What is said now, the first told first; the same array until it changes. */
export const notKeptSaid = {
  getSnapshot: (): ReadonlyArray<Said> => said,
  subscribe: listeners.add,
}

/** The person closed it. */
export const closeNotKept = (thing: NotKept): void => {
  const screen = takeScreenOf(thing)
  if (screen !== null) letHeldGo(screen)
  say(said.filter((each) => each.thing !== thing))
}
