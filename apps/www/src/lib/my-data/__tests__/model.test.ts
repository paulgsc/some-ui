/** @vitest-environment node */
import { PLACES } from "@some-ui/core-utils"
import type { LibraryTake } from "@some-ui/soundbites"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { HomeKept, HomeReading, PhoneNote } from "@/lib/my-data/model"
import {
  GROWTH_WEEKS,
  growthOf,
  kindOf,
  mondayHereOf,
  mondayOf,
  overviewOf,
  readKept,
  homeNoteOf,
  needsEvery,
} from "@/lib/my-data/model"

import { PLACE, read, WORD } from "./places"

const NOW = new Date("2026-11-02T12:00:00Z")

const KEPT: HomeKept = {
  kinds: [
    {
      of: "reflection",
      notes: 2,
      bytes: 2_000,
      setAside: 0,
      since: "2026-09-05T10:00:00.000Z",
    },
    {
      of: "studio",
      notes: 3,
      bytes: 9_000,
      setAside: 1,
      since: "2026-09-12T10:00:00.000Z",
    },
  ],
  weeks: [
    { week: "2026-10-19", notes: 3, bytes: 6_000, leftNotes: 0, leftBytes: 0 },
    { week: "2026-11-02", notes: 2, bytes: 5_000, leftNotes: 0, leftBytes: 0 },
  ],
  notes: null,
}
const READ: HomeReading = { kind: "read", kept: KEPT }

const note = (over: Partial<PhoneNote> & { id: string }): PhoneNote => ({
  of: "studio",
  at: "2026-11-01T09:00:00.000Z",
  bytes: 100,
  word: WORD.going,
  keeps: "leaving",
  ...over,
})

describe("home's answer", () => {
  it("reads what home says plays each note, and nothing from a home before it (INUSE)", () => {
    const first = {
      id: "t1",
      recordedAt: "2026-11-01T10:00:00.000Z",
      storedAt: "2026-11-01T10:01:00.000Z",
      size: 100,
      setAsideAt: null,
      deletable: true,
    }
    const usedBy = [
      {
        kind: "feed-video",
        key: "2026-w46",
        title: "Rust Rounds essay, 2026-w46",
        at: "2026-11-20T09:00:00.000Z",
        withdrawsOnDelete: true,
      },
    ]
    const read = readKept({
      status: 200,
      body: JSON.stringify({ ...KEPT, notes: [{ ...first, usedBy }] }),
    })
    expect(read.kind === "read" && read.kept.notes?.[0]?.usedBy).toEqual(usedBy)
    const older = readKept({
      status: 200,
      body: JSON.stringify({ ...KEPT, notes: [first] }),
    })
    expect(
      older.kind === "read" && older.kept.notes?.[0]?.usedBy
    ).toBeUndefined()
  })

  it("reads what home keeps, and says why when it can't", () => {
    expect(readKept({ status: 200, body: JSON.stringify(KEPT) })).toEqual(READ)
    expect(readKept({ status: 404, body: "" })).toEqual({ kind: "older" })
    expect(readKept({ status: 503, body: "" })).toEqual({
      kind: "unreachable",
    })
    expect(readKept({ status: 200, body: "{}" })).toEqual({
      kind: "unreachable",
    })
    const unknownKind = {
      ...KEPT,
      kinds: [{ ...KEPT.kinds[0], of: "diary" }],
    }
    expect(
      readKept({ status: 200, body: JSON.stringify(unknownKind) })
    ).toEqual({ kind: "unreachable" })
  })
})

describe("home's count of the record kept for good (MD2b)", () => {
  const kept = { status: 200, body: JSON.stringify(KEPT) }
  const record = (body: unknown, status = 200): HomeReading =>
    readKept(kept, { status, body: JSON.stringify(body) })

  it("reads each kind's count and since when, beside the recordings", () => {
    expect(
      record({
        kinds: [
          { kind: "sessions", count: 214, since: "2026-09-12T10:00:00.000Z" },
          { kind: "scene-asks", count: 3, since: "2026-10-31T07:15:03.120Z" },
        ],
      })
    ).toEqual({
      ...READ,
      record: {
        kind: "read",
        held: {
          sessions: { count: 214, since: "2026-09-12T10:00:00.000Z" },
          "scene-asks": { count: 3, since: "2026-10-31T07:15:03.120Z" },
        },
      },
    })
  })

  it("leaves out a kind it doesn't know, and none at all", () => {
    expect(
      record({
        kinds: [
          { kind: "diary", count: 2, since: "2026-09-12T10:00:00.000Z" },
          { kind: "jobs", count: 0, since: "2026-09-12T10:00:00.000Z" },
        ],
      })
    ).toEqual({ ...READ, record: { kind: "read", held: {} } })
  })

  it("says when home runs an older version, didn't answer, or answered what can't be read", () => {
    expect(record({}, 404)).toEqual({ ...READ, record: { kind: "older" } })
    expect(readKept(kept, "unanswered")).toEqual({
      ...READ,
      record: { kind: "unreachable" },
    })
    expect(record({}, 500)).toEqual({
      ...READ,
      record: { kind: "unreachable" },
    })
    expect(
      record({ kinds: [{ kind: "jobs", count: 1, since: "yesterday" }] })
    ).toEqual({ ...READ, record: { kind: "unreachable" } })
  })
})

describe("the overview", () => {
  it("counts a recording once: home's when home holds it, this phone's when not yet", () => {
    const view = overviewOf(
      READ,
      read([
        note({ id: "held", word: WORD.has, bytes: 999 }),
        note({ id: "going", bytes: 300 }),
        note({ id: "only", word: WORD.phone, of: "lens", bytes: 50 }),
        note({ id: "refused", word: WORD.refused, of: "lens", bytes: 10 }),
      ]),
      NOW
    )
    expect(view.homeBytes).toBe(11_000)
    expect(view.phoneBytes).toBe(360)
    expect(view.recordings).toBe(8)
    expect(view.places).toEqual({
      checking: 0,
      gone: 0,
      phone: 3,
      sent: 0,
      both: 1,
      home: 4,
    })
    expect(view.aside).toBe(1)
    expect(
      view.kinds.map((k) => [k.of, k.notes, k.bytes, k.phoneOnly])
    ).toEqual([
      ["studio", 4, 9_300, false],
      ["reflection", 2, 2_000, false],
      ["lens", 2, 60, true],
    ])
  })

  it("splits every recording by place, adding up to the whole, whatever home and this phone say (#4348)", () => {
    const homes: ReadonlyArray<HomeReading> = [
      READ,
      { kind: "unreachable" },
      { kind: "unpaired" },
    ]
    const notes = [
      note({ id: "held", word: WORD.has }),
      note({ id: "stuck", word: WORD.has, keeps: null }),
      note({ id: "going", of: "lens" }),
      note({ id: "unread", of: "lens", word: WORD.unread }),
    ]
    for (const home of homes)
      for (const phone of [
        null,
        read(),
        read(notes),
        read(notes, ["studio"]),
      ]) {
        const view = overviewOf(home, phone, NOW)
        expect(Object.values(view.places).reduce((n, m) => n + m, 0)).toBe(
          view.recordings
        )
      }
    // With no word of home's, what is here is still said to be on both.
    const away = overviewOf({ kind: "unreachable" }, read(notes), NOW)
    expect(away.places).toMatchObject({ both: 2, phone: 1, checking: 1 })
    expect(away.overstay).toBe(1)
  })

  it("counts one here whose sound home lost as this phone's alone, and nothing for one not here, which home lists no more (#4328, HLS1)", () => {
    // Home put back from an older backup: neither is on its list.
    const lost = note({ id: "lost", word: { says: "lost" } })
    const view = overviewOf(READ, read([lost]), NOW)
    expect(view.places).toMatchObject({ gone: 0, phone: 1, home: 5 })
    expect(view.recordings).toBe(6)
    expect(view.phoneBytes).toBe(lost.bytes)
  })

  it("never says only on home while this phone couldn't read its recordings, or that one (#4348)", () => {
    expect(overviewOf(READ, read([], ["all"]), NOW).places).toMatchObject({
      checking: 5,
      home: 0,
    })
    const one = note({ id: "a", word: WORD.has, unreadable: true })
    expect(overviewOf(READ, read([one]), NOW).places).toMatchObject({
      checking: 1,
      home: 4,
    })
  })

  it("never says only on home while the store that may have a copy isn't open (#4348)", () => {
    const { places } = overviewOf(READ, read([], ["studio"]), NOW)
    expect(places).toMatchObject({ checking: 3, home: 2, both: 0 })
    expect(overviewOf(READ, null, NOW).places).toMatchObject({
      checking: 5,
      home: 0,
    })
  })

  it("keeps a kind's earliest recording as its since, wherever it is", () => {
    const view = overviewOf(
      READ,
      read([note({ id: "old", at: "2026-08-01T09:00:00.000Z" })]),
      NOW
    )
    expect(view.kinds[0]?.since).toBe("2026-08-01T09:00:00.000Z")
  })

  it("counts only this phone's side until home has answered", () => {
    for (const kind of [
      "reading",
      "unpaired",
      "unreachable",
      "older",
    ] as const) {
      const view = overviewOf(
        { kind },
        read([note({ id: "a", word: WORD.phone })]),
        NOW
      )
      expect(view.home).toBe(kind)
      expect(view.homeBytes).toBeNull()
      expect(view.growth).toEqual([])
      expect(view.recordings).toBe(1)
      expect(view.places).toEqual({
        checking: 0,
        gone: 0,
        phone: 1,
        sent: 0,
        both: 0,
        home: 0,
      })
    }
  })
})

describe("how it grows on home", () => {
  it("weeks start on Monday, in UTC", () => {
    expect(mondayOf(new Date("2026-11-02T00:30:00Z"))).toBe("2026-11-02")
    expect(mondayOf(new Date("2026-11-08T23:59:00Z"))).toBe("2026-11-02")
    expect(mondayOf(new Date("2026-11-09T00:00:00Z"))).toBe("2026-11-09")
  })

  describe("where this phone is", () => {
    // Behind UTC, so late on a Sunday here is already Monday there.
    const zone = process.env.TZ
    beforeAll(() => {
      process.env.TZ = "America/Los_Angeles"
    })
    afterAll(() => {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    })

    it("puts a recording in the week its row's day is in", () => {
      const late = new Date("2026-11-09T07:30:00Z")
      expect(mondayOf(late)).toBe("2026-11-09")
      expect(mondayHereOf(late)).toBe("2026-11-02")
      expect(mondayHereOf(new Date("2026-11-09T08:30:00Z"))).toBe("2026-11-09")
    })
  })

  it("adds up week by week, drawing a week nothing arrived level, up to this week", () => {
    expect(growthOf(KEPT.weeks, new Date("2026-11-10T12:00:00Z"))).toEqual([
      { week: "2026-10-19", bytes: 6_000 },
      { week: "2026-10-26", bytes: 6_000 },
      { week: "2026-11-02", bytes: 11_000 },
      { week: "2026-11-09", bytes: 11_000 },
    ])
    expect(growthOf([], NOW)).toEqual([])
  })

  it("shows the last quarter, the room before it carried in", () => {
    const weeks = [
      {
        week: "2026-01-05",
        notes: 1,
        bytes: 1_000,
        leftNotes: 0,
        leftBytes: 0,
      },
      { week: "2026-11-02", notes: 1, bytes: 10, leftNotes: 0, leftBytes: 0 },
    ]
    const growth = growthOf(weeks, NOW)
    expect(growth).toHaveLength(GROWTH_WEEKS)
    expect(growth[0]).toEqual({ week: "2026-08-10", bytes: 1_000 })
    expect(growth.at(-1)).toEqual({ week: "2026-11-02", bytes: 1_010 })
  })

  it("lowers the week a recording was deleted in, never the week it arrived (#2477)", () => {
    const weeks = [
      {
        week: "2026-10-19",
        notes: 2,
        bytes: 5_000,
        leftNotes: 0,
        leftBytes: 0,
      },
      {
        week: "2026-11-02",
        notes: 0,
        bytes: 0,
        leftNotes: 1,
        leftBytes: 2_000,
      },
    ]
    expect(growthOf(weeks, NOW).map(({ bytes }) => bytes)).toEqual([
      5_000, 5_000, 3_000,
    ])
  })
})

describe("a kind's list", () => {
  it("says why home didn't take a recording only on one it refused (#3975)", () => {
    const refused = { why: "it's longer than home keeps.", retry: false }
    const view = kindOf(
      "game",
      "game",
      { kind: "unreachable" },
      read([
        note({ id: "r", of: "game", word: WORD.refused, refused }),
        note({ id: "g", of: "game", word: WORD.going, refused }),
      ]),
      NOW
    )
    expect(
      Object.fromEntries(view.items.map((item) => [item.id, item.refused]))
    ).toEqual({ r: refused, g: null })
  })

  const listed: HomeReading = {
    kind: "read",
    kept: {
      ...KEPT,
      notes: [
        {
          id: "on-home",
          recordedAt: "2026-10-20T09:00:00.000Z",
          storedAt: "2026-10-20T09:01:00.000Z",
          size: 3_000,
          setAsideAt: null,
          deletable: true,
          durationMs: 42_000,
          heard: "  first words ",
          heardCut: true,
          playsBack: true,
          recordingLetGoAt: null,
        },
        {
          id: "let-go",
          recordedAt: "2026-10-15T09:00:00.000Z",
          storedAt: "2026-10-15T09:01:00.000Z",
          size: 2_000,
          setAsideAt: null,
          deletable: false,
          durationMs: 3_000,
          heard: null,
          heardCut: false,
          playsBack: true,
          recordingLetGoAt: null,
        },
        {
          id: "aside",
          recordedAt: "2026-10-10T09:00:00.000Z",
          storedAt: "2026-10-10T09:01:00.000Z",
          size: 3_000,
          setAsideAt: "2026-10-11T09:00:00.000Z",
          deletable: false,
          durationMs: null,
          heard: null,
          heardCut: false,
          playsBack: false,
          recordingLetGoAt: null,
        },
      ],
    },
  }

  it("lists home's newest and this phone's, newest first, each playing from here, from home or not at all, with what home heard (MD8, MDL1)", () => {
    const view = kindOf(
      "studio",
      "studio",
      listed,
      read([
        note({ id: "on-home", word: WORD.has, at: "2026-10-20T09:00:00.000Z" }),
        note({ id: "going", at: "2026-11-01T09:00:00.000Z" }),
        note({ id: "lens", of: "lens" }),
      ]),
      NOW
    )
    expect(view.items).toEqual([
      {
        id: "going",
        of: "studio",
        at: "2026-11-01T09:00:00.000Z",
        arrivedAt: null,
        bytes: 100,
        place: PLACE.going,
        aside: false,
        plays: "here",
        durationMs: null,
        heard: { kind: "notYet" },
        deletable: false,
        wentAt: null,
        refused: null,
        saidFor: null,
      },
      {
        id: "on-home",
        of: "studio",
        at: "2026-10-20T09:00:00.000Z",
        arrivedAt: "2026-10-20T09:01:00.000Z",
        bytes: 3_000,
        place: {
          at: "both",
          since: "2026-10-20T09:01:00.000Z",
          keeps: "leaving",
        },
        aside: false,
        plays: "here",
        durationMs: 42_000,
        heard: { kind: "words", text: "first words", cut: true },
        deletable: true,
        wentAt: null,
        refused: null,
        saidFor: null,
      },
      {
        id: "let-go",
        of: "studio",
        at: "2026-10-15T09:00:00.000Z",
        arrivedAt: "2026-10-15T09:01:00.000Z",
        bytes: 2_000,
        place: { at: "home", since: "2026-10-15T09:01:00.000Z" },
        aside: false,
        plays: "home",
        durationMs: 3_000,
        heard: { kind: "silent" },
        deletable: false,
        wentAt: null,
        refused: null,
        saidFor: null,
      },
      {
        id: "aside",
        of: "studio",
        at: "2026-10-10T09:00:00.000Z",
        arrivedAt: "2026-10-10T09:01:00.000Z",
        bytes: 3_000,
        place: { at: "home", since: "2026-10-10T09:01:00.000Z" },
        aside: true,
        plays: "none",
        durationMs: null,
        heard: { kind: "notYet" },
        deletable: false,
        wentAt: null,
        refused: null,
        saidFor: null,
      },
    ])
    expect(view.notes).toBe(4)
  })

  it("says when home let a week's middle take go, and plays it from this phone only if it is still here (IW14)", () => {
    // As home sends a week's middle take once it let its recording go.
    const home: HomeReading = {
      kind: "read",
      kept: {
        ...KEPT,
        notes: [
          {
            id: "middle",
            recordedAt: "2026-11-18T09:00:00.000Z",
            storedAt: "2026-11-18T09:01:00.000Z",
            size: 2_000,
            setAsideAt: null,
            deletable: false,
            durationMs: 3_000,
            heard: "the options",
            heardCut: false,
            playsBack: false,
            recordingLetGoAt: "2026-11-23T08:00:00.000Z",
          },
        ],
      },
    }
    const gone = kindOf("interview", "interview", home, read(), NOW).items[0]
    expect(gone).toMatchObject({
      plays: "none",
      deletable: false,
      wentAt: "2026-11-23T08:00:00.000Z",
    })
    const here = kindOf(
      "interview",
      "interview",
      home,
      read([note({ id: "middle", of: "interview", word: WORD.has })]),
      NOW
    ).items[0]
    expect(here).toMatchObject({
      plays: "here",
      wentAt: "2026-11-23T08:00:00.000Z",
    })
  })

  it("counts a recording home lists as home's, though this phone hasn't heard yet", () => {
    const view = kindOf(
      "studio",
      "studio",
      listed,
      read([note({ id: "on-home", at: "2026-10-20T09:00:00.000Z" })]),
      NOW
    )
    expect(view.notes).toBe(3)
    expect(view.items.map((item) => [item.id, item.place.at])).toEqual([
      ["on-home", "both"],
      ["let-go", "home"],
      ["aside", "home"],
    ])
  })

  it("reads a note as not deletable, not playing from home and not heard when home doesn't say (MD3, MD8: an older home)", () => {
    const answer = {
      status: 200,
      body: JSON.stringify({
        ...KEPT,
        notes: [
          {
            id: "older",
            recordedAt: "2026-10-20T09:00:00.000Z",
            storedAt: "2026-10-20T09:01:00.000Z",
            size: 3_000,
            setAsideAt: null,
          },
        ],
      }),
    }
    const home = readKept(answer)
    expect(home.kind === "read" ? home.kept.notes : null).toEqual([
      expect.objectContaining({ id: "older", deletable: false }),
    ])
    expect(kindOf("studio", "studio", home, read(), NOW).items).toEqual([
      expect.objectContaining({
        id: "older",
        deletable: false,
        plays: "none",
        durationMs: null,
        heard: { kind: "unsaid" },
      }),
    ])
  })

  it("leaves out a list home gave for another kind", () => {
    const view = kindOf("studio", "lens", listed, read(), NOW)
    expect(view.items).toEqual([])
    expect(view.notes).toBe(3)
  })

  it("is empty for a kind there is none of", () => {
    expect(kindOf("jobs", "jobs", READ, read(), NOW)).toMatchObject({
      notes: 0,
      items: [],
    })
  })
})

describe("home's whole list (C2779)", () => {
  const take = (id: string, over: Partial<LibraryTake> = {}): LibraryTake => ({
    id,
    of: "studio",
    ref: "v1:1:t",
    recordedAt: "2026-10-20T09:00:00.000Z",
    storedAt: "2026-10-20T09:01:00.000Z",
    size: 1_000,
    setAsideAt: null,
    status: "kept",
    heard: null,
    ...over,
  })
  const kinds = [
    {
      of: "studio" as const,
      notes: 2,
      bytes: 1_000,
      setAside: 1,
      since: "2026-10-01T09:00:00.000Z",
    },
  ]
  const kept = { kinds, weeks: [], notes: null }
  const notes = [
    ...homeNoteOf(take("a", { status: "set-aside", setAsideAt: "2026-10-21" })),
    ...homeNoteOf(
      take("b", {
        status: "recording-let-go",
        goneAt: "2026-10-25T00:00:00.000Z",
        durationMs: 3_000,
      })
    ),
  ]

  it("leaves out what was deleted, and a kind this phone doesn't know", () => {
    expect(homeNoteOf(take("x", { status: "deleted" }))).toEqual([])
    expect(homeNoteOf(take("x", { of: "unknown" }))).toEqual([])
    expect(notes[1]).toMatchObject({
      playsBack: false,
      recordingLetGoAt: "2026-10-25T00:00:00.000Z",
      durationMs: 3_000,
    })
  })

  it("is read only when what is in hand isn't all home says it keeps", () => {
    const every = { notes }
    expect(needsEvery("studio", kept, null)).toBe(true)
    expect(needsEvery(null, kept, every)).toBe(false)
    expect(needsEvery("studio", kept, every)).toBe(false)
    // Every kind's page isn't answered by one kind's list.
    const both = {
      ...kept,
      kinds: [...kinds, { ...kinds[0], of: "lens" as const }],
    }
    expect(needsEvery(null, both, { notes })).toBe(true)
    // One more since, or one set aside since.
    const [kind] = kinds
    for (const changed of [{ notes: 3 }, { setAside: 0 }, { bytes: 2_000 }])
      expect(
        needsEvery(null, { ...kept, kinds: [{ ...kind, ...changed }] }, every)
      ).toBe(true)
    // Home's first answer holds all there is.
    expect(needsEvery("lens", { ...kept, notes: [] }, null)).toBe(false)
  })

  it("lists every kind's with this phone's, each once, home's newest as just said first", () => {
    const view = kindOf(
      null,
      null,
      { kind: "read", kept },
      read([note({ id: "a" }), note({ id: "here", of: "lens" })]),
      NOW,
      undefined,
      { notes }
    )
    expect(view.items.map((item) => [item.id, item.of]).sort()).toEqual([
      ["a", "studio"],
      ["b", "studio"],
      ["here", "lens"],
    ])
    expect(view.whole).toBe(true)
    expect(kindOf(null, null, { kind: "read", kept }, read(), NOW).whole).toBe(
      false
    )
  })

  it("lists in each place just as many as the overview counts there, where home and this phone say the same of each (#4348)", () => {
    const words: ReadonlyArray<PhoneNote["word"]> = [
      ...Object.values(WORD),
      { says: "lost" },
    ]
    // `a`, which home lists, and one it doesn't, of its kind and of another.
    const heres = words.flatMap((word) => [
      ...(word.says === "has"
        ? [[note({ id: "a", word })]]
        : [
            [note({ id: "x", word })],
            [note({ id: "x", word, of: "lens" })],
            [note({ id: "a", word: WORD.has }), note({ id: "x", word })],
          ]),
    ])
    // Left out, since the two can disagree until #4370: one this phone was
    // told home has, that home doesn't list, and one home lists, that this
    // phone never heard it took.
    // One this phone couldn't read, on home or not.
    heres.push(
      [note({ id: "a", word: WORD.has, unreadable: true })],
      [note({ id: "x", unreadable: true })]
    )
    for (const home of [
      { kind: "read", kept },
      { kind: "unreachable" },
    ] satisfies ReadonlyArray<HomeReading>)
      for (const phone of [
        ...heres.map((mine) => read(mine)),
        ...heres.map((mine) => read(mine, ["soundbite"])),
        read(),
        read([], ["studio"]),
        read([], ["all"]),
        null,
      ]) {
        const { places } = overviewOf(home, phone, NOW)
        const { items } = kindOf(null, null, home, phone, NOW, undefined, {
          notes,
        })
        for (const at of PLACES)
          expect(
            items.filter(({ place }) => place.at === at).length,
            `${at}: ${JSON.stringify(phone)}`
          ).toBe(places[at])
      }
  })

  it("never lets home's list overrule newer word on this phone: one it doesn't name keeps its row, as this phone last heard (#4348)", () => {
    // Taken home after the list in hand was read, whose counts still add up.
    const home: HomeReading = { kind: "read", kept }
    const since = "2026-12-24T09:00:00.000Z"
    const phone = read([note({ id: "x", word: { says: "has", since } })])
    expect(overviewOf(home, phone, NOW).places.both).toBe(1)
    for (const of of [null, "studio"] as const) {
      const view = kindOf(of, of, home, phone, NOW, undefined, { notes })
      expect(view.items.find(({ id }) => id === "x")?.place).toEqual({
        at: "both",
        since,
        keeps: "leaving",
      })
    }
    // With the list short of some, it is counted among this phone's copies.
    const some = kindOf(null, null, home, phone, NOW)
    expect(some.items).toEqual([])
    expect(some.copies.map(({ id }) => id)).toEqual(["x"])
  })

  it("lists nothing deleted since it was read, and never calls that whole", () => {
    const [aside, went] = notes
    const [kind] = kinds
    const { of: _of, ...left } = aside
    const every = { notes }
    // Deleted from a kind home's newest covers: only what home just said.
    const covered = kindOf(
      "studio",
      "studio",
      {
        kind: "read",
        kept: { ...kept, kinds: [{ ...kind, notes: 1 }], notes: [left] },
      },
      read(),
      NOW,
      undefined,
      every
    )
    expect(covered.items.map(({ id }) => id)).toEqual(["a"])
    expect(covered.whole).toBe(true)
    // Deleted from a longer one, its list not read again: only the newest.
    const missed = kindOf(
      "studio",
      "studio",
      {
        kind: "read",
        kept: { ...kept, kinds: [{ ...kind, notes: 3 }], notes: [left] },
      },
      read(),
      NOW,
      undefined,
      {
        notes: [aside, went, { ...went, id: "c" }, { ...went, id: "d" }],
      }
    )
    expect(missed.items.map(({ id }) => id)).toEqual(["a"])
    expect(missed.whole).toBe(false)
  })

  it("is not whole while home's side isn't known", () => {
    for (const home of ["reading", "unreachable", "busy", "older"] as const)
      expect(
        kindOf(
          "studio",
          "studio",
          { kind: home },
          read([note({ id: "x" })]),
          NOW
        ).whole
      ).toBe(false)
  })
})
