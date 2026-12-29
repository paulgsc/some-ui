/**
 * What this device wouldn't keep, for the shell to say (#2122): it hears
 * `reportNotKept` from any store, in the app or a package, from the moment
 * this module loads, and `components/not-kept-notice` shows each on whatever
 * screen is open until the person closes it. One line a thing: the same one
 * refused again is said again.
 *
 * A take is said until its notice is closed: the ones lost, and the ones
 * held to be tried again (`heldTakes`), are noted on this device, and the
 * next start says them, as lost, since what held one went with the app
 * (#4224). Where storage refuses that note too, only the notice on screen
 * says it.
 */
import {
  createListeners,
  isRecord,
  jsonOf,
  localStorageOrNull,
  removeRecord,
  writeText,
} from "@some-ui/core-utils"
import type { NotKept, NotKeptWhy } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { heldTakes } from "@some-ui/voice-capture"

import { takeScreenOf } from "./words"

/** The takes not kept that nobody has closed the notice of. */
export const TAKES_UNREAD_KEY = "some-ui.takes-not-kept.v1"

const listeners = createListeners()
/** One thing said, and why it wasn't kept. */
type Said = { readonly thing: NotKept; readonly why: NotKeptWhy }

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

/** Notes the takes said now, for the next start; none leaves no key. */
function note(): void {
  const takes = new Map<NotKept, NotKeptWhy>()
  for (const { thing, why } of said)
    if (takeScreenOf(thing) !== null) takes.set(thing, why)
  for (const [screen, { held, dropped, why }] of heldTakes.getSnapshot())
    if (held + dropped > 0) takes.set(`take:${screen}`, why)
  const storage = localStorageOrNull()
  if (storage === null) return
  // Ignored: the notice on screen says it; only a later start doesn't.
  if (takes.size === 0) removeRecord(storage, TAKES_UNREAD_KEY)
  else
    writeText(
      storage,
      TAKES_UNREAD_KEY,
      JSON.stringify([...takes].map(([thing, why]) => ({ thing, why })))
    )
}
heldTakes.subscribe(note)

const say = (next: ReadonlyArray<Said>): void => {
  said = next
  note()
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
