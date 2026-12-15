/**
 * The runtime behind What fills this phone: a read that a newer one
 * overtook is dropped, and a failed read is said and rejects only a pull.
 */
import { describe, expect, it } from "vitest"

import type { PhoneNote } from "@/lib/my-data/model"
import type { RoomPorts } from "@/lib/phone-room/runtime"
import { createPhoneRoom } from "@/lib/phone-room/runtime"

const PARTS = { databaseBytes: 100, webViewBytes: 200, quotaBytes: 1000 }

const ports = (over: Partial<RoomPorts> = {}): RoomPorts => ({
  parts: () => Promise.resolve(PARTS),
  notes: () => Promise.resolve({ notes: [], unread: [] }),
  ...over,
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
    let first: (phone: {
      notes: ReadonlyArray<PhoneNote>
      unread: []
    }) => void = () => undefined
    let reads = 0
    const room = createPhoneRoom(
      ports({
        // The first read's parts are the older figure; its notes land last.
        parts: () => {
          reads += 1
          return Promise.resolve(
            reads === 1 ? PARTS : { ...PARTS, databaseBytes: 900 }
          )
        },
        notes: () =>
          reads === 1
            ? new Promise((resolve) => {
                first = resolve
              })
            : Promise.resolve({ notes: [], unread: [] }),
      })
    )
    const older = room.refresh()
    await room.refresh()
    first({ notes: [], unread: [] })
    await older
    const { reading } = room.getSnapshot()
    expect(reading.kind === "read" && reading.breakdown.databaseBytes).toBe(900)
  })

  it("says a failed read, and rejects only a pull's", async () => {
    const room = createPhoneRoom(
      ports({ parts: () => Promise.reject(new Error("no room read")) })
    )
    await expect(room.refresh()).resolves.toBeUndefined()
    expect(room.getSnapshot().reading).toEqual({ kind: "unread" })
    await expect(room.check()).rejects.toThrow()
  })
})
