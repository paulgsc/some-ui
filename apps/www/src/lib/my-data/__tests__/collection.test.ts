/**
 * @vitest-environment node
 *
 * My data's recordings as a collection (C2642): its orders, Send again only
 * on what home may take now, and the delete path only on what `offersDelete`
 * passes; and its figures (C2779), which add up to their parts at every step
 * down, through the link to each.
 */
import {
  apartBy,
  inView,
  measured,
  openingView,
  pageOfView,
  partsOf,
  planAct,
  searchOfView,
  shownOf,
  viewOfPage,
} from "@some-ui/shared"
import { describe, expect, it } from "vitest"

import type { RecordingsView } from "@/lib/my-data/collection"
import {
  RECORDINGS,
  recordingsOf,
  partRoomOf,
  recordingsView,
  roomOf,
  viewName,
  widerView,
} from "@/lib/my-data/collection"
import type { KindItem } from "@/lib/my-data/model"
import { isOnHome, KINDS, WHERE_ORDER } from "@/lib/my-data/model"
import { KIND_NAMES, MY_DATA, WHERE_WORDS } from "@/lib/my-data/words"

const item = (id: string, over: Partial<KindItem> = {}): KindItem => ({
  id,
  of: "lens",
  at: "2026-12-01T10:00:00.000Z",
  arrivedAt: "2026-12-08T10:00:00.000Z",
  bytes: 1000,
  where: "home",
  plays: "here",
  durationMs: 1000,
  heard: { kind: "notYet" },
  deletable: false,
  wentAt: null,
  refused: null,
  saidFor: null,
  ...over,
})

const OLD = item("old", { at: "2026-11-01T10:00:00.000Z", bytes: 5000 })
const KEPT_OUT = item("kept-out", {
  at: "2026-12-04T10:00:00.000Z",
  where: "refused",
  refused: { why: "too long", retry: false },
  deletable: true,
})

const ITEMS: ReadonlyArray<KindItem> = [
  OLD,
  item("new", { at: "2026-12-10T10:00:00.000Z", durationMs: null }),
  item("refused", {
    at: "2026-12-05T10:00:00.000Z",
    where: "refused",
    refused: { why: null, retry: true },
    durationMs: 9000,
  }),
  KEPT_OUT,
]

const ids = (rows: ReadonlyArray<{ id: string }>): Array<string> =>
  rows.map((row) => row.id)

describe("recordingsOf", () => {
  const kind = recordingsOf([]).kind

  it("opens newest first, and orders by size and length", () => {
    const shown = (order: "newest" | "largest" | "longest"): Array<string> =>
      ids(shownOf(kind, ITEMS, { order, filter: null }, new Set()).rows)
    expect(shown("newest")).toEqual(["new", "refused", "kept-out", "old"])
    expect(openingView(kind).order).toBe("newest")
    expect(shown("largest")[0]).toBe("old")
    expect(shown("longest")[0]).toBe("refused")
  })

  it("orders by when it was recorded, whatever offset its time carries", () => {
    const later = item("later", { at: "2026-12-22T09:30:00Z" })
    const earlier = item("earlier", { at: "2026-12-22T10:00:00+01:00" })
    expect(
      ids(shownOf(kind, [earlier, later], openingView(kind), new Set()).rows)
    ).toEqual(["later", "earlier"])
  })

  it("belongs to what a take was said for, and to nothing where that isn't known", () => {
    const saidFor = { label: "The essay", page: "video:v1" } as const
    expect(kind.edges.up?.(item("said", { saidFor }))).toEqual([saidFor])
    expect(kind.edges.up?.(OLD)).toEqual([])
    // Among every kind's, it leads to its own kind's page too.
    const mixed = recordingsOf([], {
      sends: true,
      deletes: false,
      ofOne: false,
    })
    expect(mixed.kind.edges.up?.(OLD)).toEqual([
      { label: KIND_NAMES.lens, page: "kind:lens" },
    ])
  })

  it("sends again only what home may take now", () => {
    const all = new Set(ITEMS.map((i) => i.id))
    const shown = shownOf(kind, ITEMS, openingView(kind), all)
    expect(planAct(kind, "again", shown)).toEqual({
      kind: "run",
      act: "again",
      ids: ["refused"],
    })
  })

  it("offers the delete path only on what home marks deletable and this phone can let go", () => {
    expect(kind.deletes?.applies(KEPT_OUT)).toBe(true)
    expect(kind.deletes?.applies(OLD)).toBe(false)
    const unreadStudio = recordingsOf(["studio"]).kind
    expect(unreadStudio.deletes?.applies({ ...KEPT_OUT, of: "studio" })).toBe(
      false
    )
  })
})

describe("the recordings' figures (C2779)", () => {
  /** Recordings of every kind and place, over ten weeks. */
  const MANY = Array.from({ length: 90 }, (_, i) =>
    item(`m${String(i)}`, {
      of: KINDS[i % KINDS.length],
      where: WHERE_ORDER[(i * 7) % WHERE_ORDER.length],
      at: new Date(Date.UTC(2026, 9, 1 + ((i * 11) % 70), 9)).toISOString(),
      arrivedAt: isOnHome(WHERE_ORDER[(i * 7) % WHERE_ORDER.length])
        ? new Date(Date.UTC(2026, 9, 3 + ((i * 11) % 70), 9)).toISOString()
        : null,
      bytes: 100 + i,
      wentAt: i % 9 === 0 ? "2026-12-01T00:00:00.000Z" : null,
    })
  )
  const { room, count } = RECORDINGS.measures

  it("add up to their parts at every step down, and each part's link opens just its records", () => {
    const seen: Array<number> = []
    // The same picks made in another order are the same view: once is enough.
    const been = new Set<string>()
    const down = (view: RecordingsView, depth: number): void => {
      const { filter, picks } = view
      const name = JSON.stringify([filter, Object.entries(picks ?? {}).sort()])
      if (been.has(name)) return
      been.add(name)
      const records = inView(RECORDINGS, MANY, view)
      seen.push(depth)
      for (const group of apartBy(RECORDINGS, records, view)) {
        for (const measure of [room, count]) {
          const parts = partsOf(RECORDINGS, records, view, group, measure)
          expect(parts.reduce((sum, part) => sum + part.amount, 0)).toBe(
            measured(measure, records)
          )
          expect(parts.length).toBeGreaterThan(1)
        }
        // One path down each group is enough past the first step.
        const parts = partsOf(RECORDINGS, records, view, group, room)
        for (const part of depth === 0 ? parts : parts.slice(0, 1)) {
          const opened = viewOfPage(RECORDINGS, pageOfView(part.view))
          expect(
            inView(RECORDINGS, MANY, opened)
              .map(({ id }) => id)
              .sort()
          ).toEqual(part.records.map(({ id }) => id).sort())
          down(opened, depth + 1)
        }
      }
    }
    for (const filter of [null, "onHome", "notHome"] as const)
      down({ filter }, 0)
    expect(Math.max(...seen)).toBe(4)
  })

  it("splits what is on home from what isn't, leaving none out", () => {
    const [home, not] = (["onHome", "notHome"] as const).map(
      (filter) => inView(RECORDINGS, MANY, { filter }).length
    )
    expect(home + not).toBe(MANY.length)
  })

  it("keeps to those with a copy here, whose view says so and survives its link (C2790)", () => {
    const both = item("both")
    const homes = item("homes", { plays: "home" })
    const mine = item("mine", { where: "phone", arrivedAt: null })
    const view: RecordingsView = {
      filter: "onHome",
      picks: { kind: "lens", copy: "here" },
    }
    const opened = viewOfPage(RECORDINGS, pageOfView(view))
    expect(ids(inView(RECORDINGS, [both, homes, mine], opened))).toEqual([
      "both",
    ])
    expect(viewName(opened)).toBe(
      `${MY_DATA.figure.onHome}, ${KIND_NAMES.lens}, ${MY_DATA.figure.copy.here}`
    )
    expect(widerView(opened)).toEqual({
      view: { filter: "onHome", picks: { kind: "lens" } },
      by: "copy",
    })
  })

  it("adds up a part with a copy here as the page it opens does, its recording let go on home (C2790)", () => {
    const records = [
      item("went", { wentAt: "2026-12-01T00:00:00.000Z" }),
      item("homes", { plays: "home" }),
    ]
    const all: RecordingsView = { filter: null }
    for (const part of partsOf(
      RECORDINGS,
      records,
      all,
      "copy",
      partRoomOf(RECORDINGS, all, "copy")
    )) {
      expect(part.amount).toBe(1000)
      expect(measured(roomOf(RECORDINGS, part.view), part.records)).toBe(1000)
    }
  })

  it("counts no room for a recording home let go, and lists weeks latest first", () => {
    expect(room.by(item("w", { wentAt: "2026-12-01T00:00:00.000Z" }))).toBe(0)
    const weeks = partsOf(RECORDINGS, MANY, { filter: null }, "week", room).map(
      (part) => part.key
    )
    expect(weeks).toEqual([...weeks].sort().reverse())
  })

  it("takes what is on home apart by the week it reached home, as the growth chart counts (C2780)", () => {
    const late = item("late", { at: "2026-12-06T10:00:00.000Z" })
    const [part] = partsOf(
      RECORDINGS,
      [late],
      { filter: "onHome" },
      "arrived",
      room
    )
    expect(part.key).toBe("2026-12-07")
    expect(viewName(viewOfPage(RECORDINGS, pageOfView(part.view)))).toBe(
      `${MY_DATA.figure.onHome}, ${MY_DATA.figure.arrived("7 Dec")}`
    )
    const mixed = [late, item("here", { where: "phone", arrivedAt: null })]
    expect(
      partsOf(RECORDINGS, mixed, { filter: null }, "arrived", room).map(
        ({ label }) => label
      )
    ).toContain(MY_DATA.figure.notHome)
  })

  it("reads a view off a link, leaving out what names nothing", () => {
    expect(
      recordingsView("studio", {
        show: "onHome",
        week: "2026-12-14",
        place: "nowhere",
        kind: "lens",
      })
    ).toEqual({
      filter: "onHome",
      picks: { kind: "studio", week: "2026-12-14" },
    })
    expect(
      searchOfView(
        recordingsView(null, {
          show: "x",
          week: "2026-99-99",
          arrived: "2026-12-09",
        })
      )
    ).toEqual({})
  })

  it("names each view, and the way back up it", () => {
    const deep = recordingsView("studio", {
      show: "onHome",
      week: "2026-12-14",
    })
    expect(viewName(deep)).toBe(
      `${MY_DATA.figure.onHome}, ${KIND_NAMES.studio}, ${MY_DATA.figure.week("14 Dec")}`
    )
    // The page over it lists the part this one was.
    expect(widerView(deep)).toEqual({
      view: { filter: "onHome", picks: { kind: "studio" } },
      by: "week",
    })
    expect(widerView(recordingsView("studio", { place: "going" }))).toEqual({
      view: { filter: null, picks: { place: "going" } },
      by: "kind",
    })
    expect(widerView({ filter: "onHome" })).toBeNull()
    expect(widerView({ filter: null, picks: { kind: "lens" } })).toBeNull()
    expect(viewName({ filter: null })).toBe(MY_DATA.figure.every)
    expect(viewName({ filter: "notHome", picks: { place: "going" } })).toBe(
      WHERE_WORDS.going
    )
  })
})
