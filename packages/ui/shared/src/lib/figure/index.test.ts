/**
 * A figure's promises (C2779): the number, its parts and the list read one
 * view, so parts add up to it whatever the records; a view survives its link;
 * and a word in a link that names nothing narrows nothing.
 */
import { describe, expect, it } from "vitest"

import {
  apartBy,
  declareFigures,
  inView,
  listOfFigure,
  measured,
  ownKey,
  pageOfView,
  partsOf,
  viewOfPage,
  viewOfSearch,
} from "."
import { openingView } from "../collection"

type Rec = { id: string; kind: "a" | "b"; day: string; size: number }

const KINDS = ["a", "b"] as const
const FIGURES = declareFigures<
  Rec,
  never,
  "size",
  "big",
  never,
  { kind: "a" | "b"; day: string },
  "size"
>(
  {
    id: (r) => r.id,
    name: (r) => r.id,
    orders: { size: { label: "Size", by: (r) => r.size, desc: true } },
    order: "size",
    filters: { big: { label: "Big", keeps: (r) => r.size > 5 } },
    edges: {},
    acts: {},
  },
  {
    parts: {
      kind: {
        by: "By kind",
        of: (r) => r.kind,
        key: ownKey,
        label: (kind) => `Kind ${kind}`,
        is: (value): value is "a" | "b" => KINDS.some((k) => k === value),
        first: "largest",
      },
      day: {
        by: "By day",
        of: (r) => r.day,
        key: ownKey,
        label: ownKey,
        is: (value): value is string => value.startsWith("2026"),
        first: "last",
      },
    },
    measures: { size: { by: (r) => r.size, say: String } },
  }
)

const rec = (
  id: string,
  kind: Rec["kind"],
  day: string,
  size: number
): Rec => ({ id, kind, day, size })

const RECS = [
  rec("1", "a", "2026-01-02", 10),
  rec("2", "b", "2026-01-01", 30),
  rec("3", "a", "2026-01-01", 5),
  rec("4", "b", "2026-01-03", 0),
]
const { size } = FIGURES.measures

describe("a figure", () => {
  it("comes apart into parts that add up to it, the largest or the latest first", () => {
    const view = { filter: null }
    const kinds = partsOf(FIGURES, RECS, view, "kind", size)
    expect(kinds.map((part) => [part.label, part.amount, part.share])).toEqual([
      ["Kind b", 30, 1],
      ["Kind a", 15, 0.5],
    ])
    expect(measured(size, RECS)).toBe(45)
    expect(
      partsOf(FIGURES, RECS, view, "day", size).map((part) => part.key)
    ).toEqual(["2026-01-03", "2026-01-02", "2026-01-01"])
    // Parts of nothing, or of what adds up to nothing, have bars all the same.
    expect(partsOf(FIGURES, [], view, "kind", size)).toEqual([])
    expect(
      partsOf(FIGURES, RECS.slice(3), view, "kind", size).at(0)?.share
    ).toBe(0)
  })

  it("comes apart only by what isn't picked and differs", () => {
    expect(apartBy(FIGURES, RECS, { filter: null })).toEqual(["kind", "day"])
    expect(
      apartBy(FIGURES, RECS, { filter: null, picks: { kind: "a" } })
    ).toEqual(["day"])
    expect(apartBy(FIGURES, RECS.slice(0, 1), { filter: null })).toEqual([])
    expect(apartBy(FIGURES, [], { filter: null })).toEqual([])
  })

  it("opens each part on its own records, through its link", () => {
    const view = { filter: "big" as const, picks: { kind: "a" as const } }
    expect(viewOfPage(FIGURES, pageOfView(view))).toEqual(view)
    expect(inView(FIGURES, RECS, view).map((r) => r.id)).toEqual(["1"])
  })

  it("narrows by nothing a link's words don't name", () => {
    expect(
      viewOfSearch(FIGURES, { show: "small", kind: "c", day: 3, x: "y" })
    ).toEqual({ filter: null, picks: {} })
  })

  it("leaves its list no filters or groups, which the page has said", () => {
    const list = listOfFigure(FIGURES)
    expect(list.filters).toEqual({})
    expect(list.groups).toBeUndefined()
    expect(openingView(list).order).toBe("size")
  })
})
