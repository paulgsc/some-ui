/**
 * @vitest-environment node
 *
 * A kind's recordings as a collection (C2642): its orders and filters, Send
 * again only on what home may take now, and the delete path only on what
 * `offersDelete` passes.
 */
import { openingView, planAct, shownOf } from "@some-ui/shared"
import { describe, expect, it } from "vitest"

import { recordingsOf } from "@/lib/my-data/collection"
import type { KindItem } from "@/lib/my-data/model"

const item = (id: string, over: Partial<KindItem> = {}): KindItem => ({
  id,
  at: "2026-12-01T10:00:00.000Z",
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
  const kind = recordingsOf("lens", [])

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

  it("filters what isn't on home yet, and what home didn't take", () => {
    const shown = shownOf(kind, ITEMS, openingView(kind), new Set())
    expect(shown.count("notHome")).toBe(2)
    expect(shown.count("refused")).toBe(2)
  })

  it("belongs to what a take was said for, and to nothing where that isn't known", () => {
    const saidFor = { label: "The essay", page: "video:v1" } as const
    expect(kind.edges.up?.(item("said", { saidFor }))).toEqual([saidFor])
    expect(kind.edges.up?.(OLD)).toEqual([])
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
    const unreadStudio = recordingsOf("studio", ["studio"])
    expect(unreadStudio.deletes?.applies({ ...KEPT_OUT, where: "home" })).toBe(
      false
    )
  })
})
