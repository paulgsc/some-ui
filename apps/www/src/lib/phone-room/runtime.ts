/**
 * What fills this phone, read (#3976): the runtime that owns the reads, over
 * ports, and decides which answer is stale; the page reads its snapshot and
 * dispatches. Pure parts are `./model`'s.
 *
 * - `refresh` reads the phone's room and My data's read of its recordings
 *   together; an answer that lands after a newer read began is dropped. It
 *   never rejects: a read that fails says so in the snapshot. `check` is the
 *   same read for a pull, rejecting when it couldn't.
 * - While any recording isn't placed yet (the pairing record still being
 *   read), it reads again by itself once it is (#3152), as My data does.
 */
import { createListeners } from "@some-ui/core-utils"

import type { StorageUse } from "@/lib/device-backend/storage"
import type { PhoneRead } from "@/lib/my-data/model"

import type { Breakdown } from "./model"
import { breakdownOf } from "./model"

export type RoomPorts = {
  /** The phone's room, as the storage budget reads it; rejects when it can't. */
  readonly use: () => Promise<StorageUse>
  /** My data's read of this phone's recordings. */
  readonly phone: () => Promise<PhoneRead>
  /**
   * Calls `listener` once the pairing record has been read, at once if it
   * has; returns the unsubscribe.
   */
  readonly placesKnown: (listener: () => void) => () => void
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
  /** The wait for the pairing to be known, while one is out. */
  let unplaced: (() => void) | null = null

  /** Once the pairing is known, reads again (one wait at a time). */
  const readOncePlaced = (): void => {
    if (unplaced !== null) return
    const wait = { known: false }
    const stop = ports.placesKnown(() => {
      if (wait.known) return
      wait.known = true
      unplaced?.()
      unplaced = null
      void read()
    })
    // Known already: the listener ran before there was a wait to keep.
    if (wait.known) stop()
    else unplaced = stop
  }

  /** Reads, and answers what this read found, whether or not it was newest. */
  const read = async (): Promise<RoomReading> => {
    const mine = ++latest
    let next: RoomReading
    try {
      const [use, phone] = await Promise.all([ports.use(), ports.phone()])
      next = { kind: "read", breakdown: breakdownOf(use, phone) }
      // Only the newest read waits for places: an overtaken one is moot.
      if (
        mine === latest &&
        phone.notes.some((note) => note.word.says === "unread")
      ) {
        readOncePlaced()
      }
    } catch {
      next = { kind: "unread" }
    }
    // A newer read began: its answer says where the phone stands.
    if (mine === latest) {
      snapshot = { reading: next }
      listeners.notify()
    }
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
