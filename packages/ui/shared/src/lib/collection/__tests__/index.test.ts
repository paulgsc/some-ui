/**
 * A collection's pure half: the declared order and filter, selection that
 * only ever holds what an act applies to, and a plan that runs an act on the
 * selected records it applies to.
 */
import { describe, expect, it } from "vitest"

import type { Shown } from ".."
import {
  allOrNone,
  declareKind,
  deletable,
  MANY_DOES,
  openingView,
  planAct,
  selectable,
  shownOf,
  toggled,
} from ".."

type Rec = { id: string; at: number; ms: number; refused: boolean }

const KIND = declareKind<Rec>()({
  id: (r) => r.id,
  name: (r) => `the take ${r.id}`,
  orders: {
    newest: { label: "Newest", by: (r) => r.at, desc: true },
    longest: { label: "Longest", by: (r) => r.ms, desc: true },
    name: { label: "Name", by: (r) => r.id, desc: false },
  },
  order: "newest",
  filters: {
    refused: { label: "Not taken", keeps: (r) => r.refused },
  },
  edges: {},
  acts: {
    again: {
      does: "sendHome",
      label: "Send again",
      applies: (r) => r.refused,
      doing: (n) => `Sending ${n}…`,
      done: (n) => `Sent ${n}`,
    },
  },
  deletes: { applies: (r) => r.id !== "c", label: (n) => `Delete ${n}…` },
})

const RECS: ReadonlyArray<Rec> = [
  { id: "a", at: 1, ms: 30, refused: true },
  { id: "b", at: 3, ms: 10, refused: false },
  { id: "c", at: 2, ms: 20, refused: true },
]

const ids = (shown: Shown<Rec, "refused">): Array<string> =>
  shown.rows.map((row) => row.id)

describe("shownOf", () => {
  it("opens in the kind's order, every record", () => {
    const shown = shownOf(KIND, RECS, openingView(KIND), new Set())
    expect(ids(shown)).toEqual(["b", "c", "a"])
    expect(shown.total).toBe(3)
    expect(shown.count("refused")).toBe(2)
  })

  it("orders by each declared field, either way", () => {
    const by = (order: "longest" | "name"): Array<string> =>
      ids(shownOf(KIND, RECS, { order, filter: null }, new Set()))
    expect(by("longest")).toEqual(["a", "c", "b"])
    expect(by("name")).toEqual(["a", "b", "c"])
  })

  it("keeps what the filter keeps, counting from every record", () => {
    const shown = shownOf(
      KIND,
      RECS,
      { order: "newest", filter: "refused" },
      new Set()
    )
    expect(ids(shown)).toEqual(["c", "a"])
    expect(shown.count("refused")).toBe(2)
  })

  it("selects only rows an act or the delete path applies to", () => {
    const none = declareKind<Rec>()({ ...KIND, deletes: undefined })
    expect(selectable(KIND, RECS[1]!)).toBe(true)
    expect(selectable(none, RECS[1]!)).toBe(false)
    const shown = shownOf(none, RECS, openingView(none), new Set(["a", "b"]))
    expect(shown.rows.map((row) => [row.id, row.selected])).toEqual([
      ["b", false],
      ["c", false],
      ["a", true],
    ])
    expect(shown.selected).toBe(1)
    expect(shown.allSelected).toBe(false)
  })

  it("counts only what is shown as selected", () => {
    const shown = shownOf(
      KIND,
      RECS,
      { order: "newest", filter: "refused" },
      new Set(["b", "c", "a"])
    )
    expect(shown.selected).toBe(2)
    expect(shown.allSelected).toBe(true)
  })
})

describe("selection", () => {
  it("turns one over", () => {
    expect([...toggled(new Set(["a"]), "b")]).toEqual(["a", "b"])
    expect([...toggled(new Set(["a"]), "a")]).toEqual([])
  })

  it("selects all selectable rows shown, then none", () => {
    const shown = shownOf(KIND, RECS, openingView(KIND), new Set())
    const all = allOrNone(shown)
    expect([...all].sort()).toEqual(["a", "b", "c"])
    expect([...allOrNone(shownOf(KIND, RECS, openingView(KIND), all))]).toEqual(
      []
    )
  })
})

describe("planAct", () => {
  it("runs an act on the selected rows it applies to", () => {
    const shown = shownOf(KIND, RECS, openingView(KIND), new Set(["a", "b"]))
    expect(planAct(KIND, "again", shown)).toEqual({
      kind: "run",
      act: "again",
      ids: ["a"],
    })
  })

  it("plans nothing when it applies to none selected", () => {
    const shown = shownOf(KIND, RECS, openingView(KIND), new Set(["b"]))
    expect(planAct(KIND, "again", shown)).toEqual({ kind: "none" })
  })

  it("leaves out what the filter hides", () => {
    const shown = shownOf(
      KIND,
      RECS,
      { order: "newest", filter: "refused" },
      new Set(["a", "b", "c"])
    )
    expect(deletable(KIND, shown)).toEqual(["a"])
  })
})

describe("a many-ready act never discards", () => {
  it("does only what keeps the record", () => {
    expect(MANY_DOES).toEqual([
      "setAside",
      "archive",
      "bringBack",
      "sendHome",
      "keep",
    ])
    expect(
      MANY_DOES.some((does) => /delete|remove|discard|drop/i.test(does))
    ).toBe(false)
  })
})
