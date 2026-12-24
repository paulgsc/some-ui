/**
 * The runtime behind What fills this phone: a read that a newer one
 * overtook is dropped, a failed read is said and rejects only a pull, and a
 * read with recordings not placed yet reads again once places are known.
 */
import { describe, expect, it } from "vitest"

import type { PhoneRead } from "@/lib/my-data/model"
import type { RoomPorts } from "@/lib/phone-room/runtime"
import { createPhoneRoom } from "@/lib/phone-room/runtime"

const USE = { databaseBytes: 100, webViewBytes: 200, quotaBytes: 1000 }
const EMPTY: PhoneRead = { notes: [], unread: [] }

const ports = (over: Partial<RoomPorts> = {}): RoomPorts => ({
  use: () => Promise.resolve(USE),
  phone: () => Promise.resolve(EMPTY),
  placesKnown: () => () => undefined,
  ...over,
})

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

describe("createPhoneRoom", () => {
  it("reads the room and says it", async () => {
    const room = createPhoneRoom(ports())
    expect(room.getSnapshot().reading).toEqual({ kind: "reading" })
    await room.refresh()
    const { reading } = room.getSnapshot()
    expect(reading.kind === "read" && reading.breakdown.total).toBe(300)
  })

  it("drops a read a newer one overtook", async () => {
    let first: (phone: PhoneRead) => void = () => undefined
    let reads = 0
    const room = createPhoneRoom(
      ports({
        // The first read's room is the older figure; its recordings land last.
        use: () => {
          reads += 1
          return Promise.resolve(
            reads === 1 ? USE : { ...USE, databaseBytes: 900 }
          )
        },
        phone: () =>
          reads === 1
            ? new Promise((resolve) => {
                first = resolve
              })
            : Promise.resolve(EMPTY),
      })
    )
    const older = room.refresh()
    await room.refresh()
    first(EMPTY)
    await older
    const { reading } = room.getSnapshot()
    expect(reading.kind === "read" && reading.breakdown.databaseBytes).toBe(900)
  })

  it("says a failed read, and rejects only a pull's", async () => {
    const room = createPhoneRoom(
      ports({ use: () => Promise.reject(new Error("no room read")) })
    )
    await expect(room.refresh()).resolves.toBeUndefined()
    expect(room.getSnapshot().reading).toEqual({ kind: "unread" })
    await expect(room.check()).rejects.toThrow()
  })

  it("reads again by itself once the places it couldn't say are known (#3152)", async () => {
    const at = "2026-12-15T09:00:00.000Z"
    let placed = false
    let known: () => void = () => undefined
    let waits = 0
    const room = createPhoneRoom(
      ports({
        phone: () =>
          Promise.resolve({
            notes: [
              {
                id: "a",
                of: "lens",
                at,
                bytes: 10,
                word: placed
                  ? { says: "has", since: null }
                  : { says: "unread" },
                keeps: null,
              },
            ],
            unread: [],
          }),
        placesKnown: (listener) => {
          waits += 1
          known = listener
          return (): void => undefined
        },
      })
    )
    await room.refresh()
    await room.refresh()
    // One wait, however many reads saw a place not known yet.
    expect(waits).toBe(1)
    placed = true
    known()
    await settle()
    const { reading } = room.getSnapshot()
    expect(
      reading.kind === "read" && reading.breakdown.kinds[0]?.parts.both.count
    ).toBe(1)
  })
})
