/**
 * What fills this phone, read (#3976): the runtime that owns the reads, over
 * ports, and decides which answer is stale; the page reads its snapshot and
 * dispatches. Pure parts are `./model`'s.
 *
 * - `refresh` reads the phone's room and My data's read of its recordings
 *   together; an answer that lands after a newer read began is dropped. It
 *   never rejects: a read that fails says so in the snapshot. `check` is the
 *   same read for a pull, rejecting when it couldn't.
 * - `letGoHeld` runs LG1's let-go now (copies home holds leave this phone,
 *   for the kinds whose stores let go), then reads again, and once more
 *   after `SETTLE_MS`: LG1 starts each store's let-go without waiting on it
 *   (`letGoHeld`), so the first read can land before a store's deletes.
 */
import { createListeners } from "@some-ui/core-utils"

import type { PhoneNote } from "@/lib/my-data/model"

import type { Breakdown, RoomParts } from "./model"
import { breakdownOf } from "./model"

/** How long after a let-go the room is read again, for the stores' deletes. */
export const SETTLE_MS = 1500

export type RoomPorts = {
  readonly parts: () => Promise<RoomParts>
  readonly notes: () => Promise<ReadonlyArray<PhoneNote>>
  /** LG1's let-go, as `lib/home-link/voice-let-go` runs it. */
  readonly letGoHeld: () => void
  /** Waits `ms`: the settle before reading again. */
  readonly wait: (ms: number) => Promise<void>
}

type RoomReading =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly breakdown: Breakdown }
  | { readonly kind: "unread" }

export type RoomSnapshot = {
  readonly reading: RoomReading
  /** A let-go asked for and not read again since. */
  readonly lettingGo: boolean
}

export type PhoneRoom = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => RoomSnapshot
  /** Reads again; never rejects. */
  refresh: () => Promise<void>
  /** Reads again for a pull; rejects when it couldn't. */
  check: () => Promise<void>
  /** Lets go of copies home holds now (LG1), then reads again. */
  letGoHeld: () => Promise<void>
}

export function createPhoneRoom(ports: RoomPorts): PhoneRoom {
  const listeners = createListeners()
  let snapshot: RoomSnapshot = {
    reading: { kind: "reading" },
    lettingGo: false,
  }
  let latest = 0

  const set = (next: Partial<RoomSnapshot>): void => {
    snapshot = { ...snapshot, ...next }
    listeners.notify()
  }

  /** Reads, and answers what this read found, whether or not it was newest. */
  const read = async (): Promise<RoomReading> => {
    const mine = ++latest
    let next: RoomReading
    try {
      const [parts, notes] = await Promise.all([ports.parts(), ports.notes()])
      next = { kind: "read", breakdown: breakdownOf(parts, notes) }
    } catch {
      next = { kind: "unread" }
    }
    // A newer read began: its answer says where the phone stands.
    if (mine === latest) set({ reading: next })
    return next
  }

  return {
    subscribe: listeners.add,
    getSnapshot: () => snapshot,
    refresh: async (): Promise<void> => {
      await read()
    },
    check: async (): Promise<void> => {
      if ((await read()).kind === "unread") {
        throw new Error("what fills this phone could not be read")
      }
    },
    letGoHeld: async (): Promise<void> => {
      // One at a time: a second tap while one settles asks nothing new.
      if (snapshot.lettingGo) return
      set({ lettingGo: true })
      ports.letGoHeld()
      await read()
      await ports.wait(SETTLE_MS)
      await read()
      set({ lettingGo: false })
    },
  }
}
