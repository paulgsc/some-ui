/**
 * What fills this phone adds up to the figure Settings shows (#3976): the
 * database, each kind split by what home has too, and the rest of the
 * WebView's estimate.
 */
import { measured } from "@some-ui/shared"
import { describe, expect, it } from "vitest"

import { RECORDINGS, recordsOf, roomOf } from "@/lib/my-data/collection"
import type { HomeReading, PhoneNote, PhoneRead } from "@/lib/my-data/model"
import { kindOf } from "@/lib/my-data/model"
import { breakdownOf, viewOf } from "@/lib/phone-room/model"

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

describe("each number and the list it opens (EDGES, C2790)", () => {
  const NOTES = [
    note("lone", "lens", 300, "phone"),
    note("going", "lens", 200, "going"),
    note("refused", "lens", 50, "refused"),
    note("both", "lens", 1000, "home"),
    // Home let its recording go; the copy here still takes its room.
    note("went", "lens", 400, "home"),
    note("other", "game", 70, "home"),
  ]
  const homes = (ids: ReadonlyArray<string>, count: number): HomeReading => ({
    kind: "read",
    kept: {
      kinds: [
        {
          of: "lens",
          notes: count,
          bytes: 1000,
          setAside: 0,
          since: "2026-12-01T00:00:00.000Z",
        },
      ],
      weeks: [],
      notes: ids.map((id) => ({
        id,
        recordedAt: "2026-12-15T09:00:00.000Z",
        storedAt: "2026-12-15T10:00:00.000Z",
        size: id === "went" ? 400 : 1000,
        setAsideAt: null,
        deletable: false,
        durationMs: null,
        heardCut: false,
        playsBack: false,
        recordingLetGoAt: id === "went" ? "2026-12-16T00:00:00.000Z" : null,
      })),
    },
  })
  const HOMES: ReadonlyArray<readonly [string, HomeReading]> = [
    ["home not asked yet", { kind: "reading" }],
    ["no answer from home", { kind: "unreachable" }],
    ["part of home's list", homes(["both"], 60)],
    ["all of home's list", homes(["both", "went", "elsewhere"], 3)],
  ]

  it.each(HOMES)("count the same recordings and room with %s", (_, home) => {
    const lens = breakdownOf(USE, read(NOTES)).kinds.find(
      ({ of }) => of === "lens"
    )
    if (lens === undefined) throw new Error("no lens takes")
    const list = kindOf("lens", "lens", home, NOTES, new Date())
    const said = (
      place: PhoneNote["place"] | null
    ): { bytes: number; count: number } => {
      const view = viewOf("lens", place)
      const records = recordsOf(RECORDINGS, list, view)
      return {
        bytes: measured(roomOf(RECORDINGS, view), records),
        count: records.length,
      }
    }
    for (const place of ["phone", "going", "refused", "home"] as const)
      expect(said(place)).toEqual(lens.parts[place])
    expect(said(null)).toEqual({ bytes: lens.bytes, count: 5 })
  })
})
