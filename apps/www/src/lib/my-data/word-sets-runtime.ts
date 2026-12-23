/**
 * My data's Korean word sets (MD7, #2496): the runtime that owns the phone's
 * word-set store, over `./word-sets`' pure step. The page reads the snapshot.
 *
 * - **The store is opened once,** on the first read; a later `open` or drag
 *   down reads it again, so a set added, or one that left, since shows.
 * - **It is read again by itself once the pairing is known,** when it was
 *   read before that: until then no set is said to be home's or not (PO1).
 * - **Nothing here changes a set.** A set leaves only to make room for a new
 *   one, once home holds it (C2415).
 */
import { createListeners } from "@some-ui/core-utils"
import type { PhoneWordSets } from "@some-ui/topik"

import type { WordSetsEvent, WordSetsState } from "./word-sets"
import { READING, stepWordSets } from "./word-sets"

export type WordSetsPorts = {
  /** This phone's word sets; rejects when they can't be opened. */
  readonly open: () => Promise<PhoneWordSets>
  /** Calls its listener once the pairing is known; returns the stop. */
  readonly placesKnown: (listener: () => void) => () => void
  /** Reports a store that couldn't be opened. */
  readonly failed: (error: unknown) => void
}

export type WordSetsPage = {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => WordSetsState
  /** Reads the sets, on the page's open. */
  readonly open: () => void
  /** A drag down's read again (PULL1): rejects when they couldn't be read. */
  readonly checkAgain: () => Promise<void>
}

export function createWordSetsPage(ports: WordSetsPorts): WordSetsPage {
  let state: WordSetsState = READING
  let sets: Promise<PhoneWordSets> | null = null
  const listeners = createListeners()

  const dispatch = (event: WordSetsEvent): void => {
    const next = stepWordSets(state, event)
    if (next === state) return
    state = next
    listeners.notify()
  }

  /** Whether the one wait for the pairing to be known has been asked for. */
  let waits = false

  const read = async (): Promise<void> => {
    sets ??= ports.open()
    let held: PhoneWordSets
    try {
      held = await sets
    } catch (error) {
      sets = null
      ports.failed(error)
      dispatch({ type: "unread" })
      throw error
    }
    const list = held.list()
    dispatch({ type: "read", list })
    if (waits || !list.sets.some((row) => row.atHome === "unread")) return
    waits = true
    // Known once per page load, as this page is made: it fires once and ends.
    ports.placesKnown(() => {
      dispatch({ type: "read", list: held.list() })
    })
  }

  return {
    subscribe: listeners.add,
    getSnapshot: () => state,
    open(): void {
      read().catch(() => {
        // Ignored: `read` reported it and the page says it as `unread`.
      })
    },
    checkAgain: () => read(),
  }
}
