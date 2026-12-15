/**
 * What fills this phone, read (#3976): the runtime that owns the reads, over
 * ports, and decides which answer is stale; the page reads its snapshot and
 * dispatches. Pure parts are `./model`'s.
 *
 * - `refresh` reads the phone's room and My data's read of its recordings
 *   together; an answer that lands after a newer read began is dropped. It
 *   never rejects: a read that fails says so in the snapshot. `check` is the
 *   same read for a pull, rejecting when it couldn't.
 */
import { createListeners } from "@some-ui/core-utils"

import type { PhoneNote } from "@/lib/my-data/model"

import type { Breakdown, RoomParts } from "./model"
import { breakdownOf } from "./model"

export type RoomPorts = {
  readonly parts: () => Promise<RoomParts>
  /** My data's read: each recording, and the stores not open yet. */
  readonly notes: () => Promise<{
    readonly notes: ReadonlyArray<PhoneNote>
    readonly unread: ReadonlyArray<"studio" | "soundbite">
  }>
}

type RoomReading =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly breakdown: Breakdown }
  | { readonly kind: "unread" }

export type RoomSnapshot = { readonly reading: RoomReading }

export type PhoneRoom = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => RoomSnapshot
  /** Reads again; never rejects. */
  refresh: () => Promise<void>
  /** Reads again for a pull; rejects when it couldn't. */
  check: () => Promise<void>
}

export function createPhoneRoom(ports: RoomPorts): PhoneRoom {
  const listeners = createListeners()
  let snapshot: RoomSnapshot = { reading: { kind: "reading" } }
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
      const [parts, phone] = await Promise.all([ports.parts(), ports.notes()])
      next = {
        kind: "read",
        breakdown: breakdownOf(parts, phone.notes, phone.unread),
      }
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
  }
}
