/**
 * What fills this phone adds up to the figure Settings shows (#3976): the
 * database, each kind split by what home has too, and the rest of the
 * WebView's estimate.
 */
import { describe, expect, it } from "vitest"

import type { PhoneNote } from "@/lib/my-data/model"
import { breakdownOf, offersLetGo } from "@/lib/phone-room/model"

const note = (
  id: string,
  of: PhoneNote["of"],
  bytes: number,
  place: PhoneNote["place"]
): PhoneNote => ({ id, of, at: "2026-12-15T09:00:00.000Z", bytes, place })

const PARTS = { databaseBytes: 3000, webViewBytes: 10_000, quotaBytes: 25_000 }

describe("breakdownOf", () => {
  it("adds up to the figure: database, each kind, and the rest", () => {
    const b = breakdownOf(PARTS, [
      note("a", "lens", 1000, "home"),
      note("b", "lens", 2000, "phone"),
      note("c", "game", 4000, "going"),
    ])
    expect(b.total).toBe(13_000)
    const kinds = b.kinds.reduce(
      (sum, k) => sum + k.homeToo.bytes + k.onlyHere.bytes,
      0
    )
    expect(b.databaseBytes + kinds + b.otherBytes).toBe(b.total)
    // The largest first.
    expect(b.kinds.map((k) => k.of)).toEqual(["game", "lens"])
    expect(b.kinds[1]).toEqual({
      of: "lens",
      homeToo: { bytes: 1000, count: 1 },
      onlyHere: { bytes: 2000, count: 1 },
    })
  })

  it("never says less than nothing is left when the estimate runs short", () => {
    const b = breakdownOf({ ...PARTS, webViewBytes: 500 }, [
      note("a", "scene", 1000, "phone"),
    ])
    expect(b.otherBytes).toBe(0)
  })

  it("lists no kind this phone holds none of", () => {
    expect(breakdownOf(PARTS, []).kinds).toEqual([])
  })
})

describe("offersLetGo", () => {
  it("offers LG1's let-go only for a kind whose store lets go, with copies home has", () => {
    const [game, lens] = breakdownOf(PARTS, [
      note("a", "game", 10, "home"),
      note("b", "lens", 5, "home"),
    ]).kinds
    expect(game !== undefined && offersLetGo(game)).toBe(true)
    expect(lens !== undefined && offersLetGo(lens)).toBe(false)
  })
})
