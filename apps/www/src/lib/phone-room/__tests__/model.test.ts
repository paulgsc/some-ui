/**
 * What fills this phone adds up to the figure Settings shows (#3976): the
 * database, each kind split by what home has too, and the rest of the
 * WebView's estimate.
 */
import { describe, expect, it } from "vitest"

import type { PhoneNote, PhoneRead } from "@/lib/my-data/model"
import { breakdownOf } from "@/lib/phone-room/model"

const note = (
  id: string,
  of: PhoneNote["of"],
  bytes: number,
  place: PhoneNote["place"]
): PhoneNote => ({ id, of, at: "2026-12-15T09:00:00.000Z", bytes, place })

const USE = { databaseBytes: 3000, webViewBytes: 10_000, quotaBytes: 25_000 }

const read = (
  notes: ReadonlyArray<PhoneNote>,
  unread: PhoneRead["unread"] = []
): PhoneRead => ({ notes, unread })

describe("breakdownOf", () => {
  it("adds up to the figure: database, each kind, and the rest", () => {
    const b = breakdownOf(
      USE,
      read([
        note("a", "lens", 1000, "home"),
        note("b", "lens", 2000, "phone"),
        note("c", "game", 4000, "going"),
      ])
    )
    expect(b.total).toBe(13_000)
    const kinds = b.kinds.reduce((sum, k) => sum + k.bytes, 0)
    expect(b.databaseBytes + kinds + b.otherBytes).toBe(b.total)
    // The largest first.
    expect(b.kinds.map((k) => k.of)).toEqual(["game", "lens"])
    expect(b.kinds[1]).toEqual({
      of: "lens",
      parts: {
        unknown: { bytes: 0, count: 0 },
        phone: { bytes: 2000, count: 1 },
        refused: { bytes: 0, count: 0 },
        going: { bytes: 0, count: 0 },
        home: { bytes: 1000, count: 1 },
      },
      bytes: 3000,
    })
  })

  it("never says less than nothing is left when the estimate runs short", () => {
    const b = breakdownOf(
      { ...USE, webViewBytes: 500 },
      read([note("a", "scene", 1000, "phone")])
    )
    expect(b.otherBytes).toBe(0)
  })

  it("lists no kind this phone holds none of", () => {
    expect(breakdownOf(USE, read([])).kinds).toEqual([])
  })
})

it("keeps what this phone can't place yet apart, and names stores not counted", () => {
  const b = breakdownOf(
    USE,
    read(
      [
        note("a", "lens", 300, "unknown"),
        note("b", "lens", 200, "going"),
        note("c", "lens", 50, "refused"),
      ],
      ["studio"]
    )
  )
  expect(b.kinds[0]).toEqual({
    of: "lens",
    parts: {
      unknown: { bytes: 300, count: 1 },
      phone: { bytes: 0, count: 0 },
      // One home wouldn't take is its own count, not "only here" (#3975).
      refused: { bytes: 50, count: 1 },
      going: { bytes: 200, count: 1 },
      home: { bytes: 0, count: 0 },
    },
    bytes: 550,
  })
  expect(b.uncounted).toEqual(["studio"])
})
