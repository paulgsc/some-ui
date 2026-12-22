/**
 * A collection's pure half: the declared order and filter, selection that
 * only ever holds what an act applies to, and a plan that runs an act on the
 * selected records it applies to.
 */
import { describe, expect, it } from "vitest"

import type { CollectionKind, Picks, Shown } from ".."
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

/** Two shapes of one kind, and a row that is no record. */
type Mixed =
  | { shape: "home"; id: string; at: number; about: string | null }
  | { shape: "phone"; id: string; at: number; about: string | null }
  | { shape: "moment"; id: string; at: number }

type Place = "home" | "phone"
type Values = { place: Place; about: { name: string } }

const MIXED: CollectionKind<
  Mixed,
  never,
  "newest" | "about",
  never,
  never,
  Values
> = {
  id: (r) => r.id,
  name: (r) => r.id,
  orders: {
    newest: { label: "Newest", by: (r) => r.at, desc: true },
    about: {
      label: "By what it's about",
      by: (r) => (r.shape === "moment" ? "game" : r.about),
      desc: false,
      then: { by: (r) => r.at, desc: true },
    },
  },
  order: "newest",
  filters: {},
  groups: {
    place: {
      of: (r): Place | null => (r.shape === "moment" ? null : r.shape),
      key: (place) => place,
      label: (place) => (place === "home" ? "On home" : "On this phone"),
      dot: (place) => place,
      inOrder: ["phone", "home"],
    },
    about: {
      of: (r): { name: string } | null =>
        r.shape === "moment" || r.about === null ? null : { name: r.about },
      key: ({ name }) => name,
      label: ({ name }) => name.toUpperCase(),
      folds: ({ name }) => name === "shelf",
    },
  },
  role: (r) =>
    r.shape === "moment"
      ? "between"
      : r.id === "recorder"
        ? "elsewhere"
        : "record",
  edges: {},
  acts: {},
  deletes: { applies: () => true, label: (n) => `Delete ${n}…` },
}

const MIX: ReadonlyArray<Mixed> = [
  { shape: "home", id: "h1", at: 5, about: "game" },
  { shape: "home", id: "h2", at: 2, about: "week" },
  { shape: "home", id: "h3", at: 1, about: "shelf" },
  { shape: "phone", id: "p1", at: 4, about: "game" },
  { shape: "phone", id: "recorder", at: 6, about: null },
  { shape: "moment", id: "m1", at: 3 },
]

type MixedPicks = Picks<Values>

const mixed = (
  picks: MixedPicks = {},
  order: "newest" | "about" = "newest",
  records = MIX,
  selected: ReadonlySet<string> = new Set()
): Shown<Mixed, never, Values> =>
  shownOf(MIXED, records, { order, filter: null, picks }, selected)

const chipsOf = (picks?: MixedPicks): Array<[string, number]> =>
  mixed(picks).chips.map((chip) => [chip.label, chip.count])

describe("groups", () => {
  it("offers each value the records have, in the order declared or first seen", () => {
    expect(chipsOf()).toEqual([
      ["On this phone", 2],
      ["On home", 3],
      ["GAME", 2],
      ["WEEK", 1],
      ["SHELF", 1],
    ])
  })

  it("counts each chip under what the other groups pick, and shows as many", () => {
    for (const first of mixed().chips) {
      const after = mixed(first.tapped)
      expect(after.rows.filter((r) => r.role === "record").length).toBe(
        first.count - after.elsewhere.length
      )
      for (const second of after.chips.filter((chip) => !chip.picked)) {
        const both = mixed(second.tapped)
        expect(
          both.rows.filter((r) => r.role === "record").length +
            both.elsewhere.length
        ).toBe(second.count)
      }
    }
  })

  it("lets a chip go when it is tapped again, and keeps one picked that nothing has", () => {
    const gone = { about: { name: "gone" } }
    const chip = mixed(gone).chips.find((each) => each.label === "GONE")
    expect(chip?.count).toBe(0)
    expect(chip?.picked).toBe(true)
    expect(chip?.tapped.about).toBeNull()
  })

  it("keeps each chip in its place when one is picked", () => {
    const labels = (picks?: MixedPicks): Array<string> =>
      mixed(picks).chips.map((chip) => chip.label)
    expect(labels({ about: { name: "shelf" } }).slice(-3)).toEqual([
      "GAME",
      "WEEK",
      "SHELF",
    ])
  })

  it("counts a filter beside the groups under what they pick", () => {
    const BOTH: CollectionKind<
      Rec,
      never,
      "newest",
      "refused",
      never,
      { id: string }
    > = {
      id: (r) => r.id,
      name: (r) => r.id,
      orders: { newest: { label: "Newest", by: (r) => r.at, desc: true } },
      order: "newest",
      filters: { refused: { label: "Not taken", keeps: (r) => r.refused } },
      groups: { id: { of: (r) => r.id, key: (id) => id, label: (id) => id } },
      edges: {},
      acts: {},
    }
    const view = { order: "newest", filter: null, picks: { id: "b" } } as const
    const both = shownOf(BOTH, RECS, view, new Set())
    expect([both.total, both.count("refused")]).toEqual([1, 0])
  })

  it("keeps one picked that the declared order doesn't offer, so it can be let go", () => {
    const NARROW = {
      ...MIXED,
      groups: {
        ...MIXED.groups!,
        place: { ...MIXED.groups!.place, inOrder: ["home"] as const },
      },
    }
    const picks = { place: "phone" } as const
    const view = { order: "newest", filter: null, picks } as const
    const chip = shownOf(NARROW, MIX, view, new Set()).chips.find(
      ({ picked }) => picked
    )
    expect(chip?.tapped.place).toBeNull()
  })

  it("marks a chip with its value's dot", () => {
    expect(mixed().chips.map(({ dot }) => dot)).toEqual([
      "phone",
      "home",
      null,
      null,
      null,
    ])
  })

  it("folds a value under its own heading only while its group picks nothing", () => {
    const folds = (picks?: MixedPicks): Array<string | null> =>
      mixed(picks)
        .rows.filter(({ id }) => id === "h3")
        .map(({ fold }) => fold)
    expect(folds()).toEqual(["SHELF"])
    expect(folds({ place: "home" })).toEqual(["SHELF"])
    expect(folds({ about: { name: "shelf" } })).toEqual([null])
  })
})

describe("a row's role", () => {
  it("places one that is no record by the order, whatever is picked, and never counts or selects it", () => {
    const all = new Set(MIX.map(({ id }) => id))
    const shown = mixed({ about: { name: "game" } }, "newest", MIX, all)
    expect(shown.rows.map((r) => [r.id, r.selected])).toEqual([
      ["h1", true],
      ["p1", true],
      ["m1", false],
    ])
    expect(shown.selected).toBe(2)
    expect([...allOrNone(mixed())]).not.toContain("m1")
    expect(mixed().total).toBe(5)
    expect(selectable(MIXED, MIX[5]!)).toBe(false)
  })

  it("counts one the host draws elsewhere, and doesn't list it", () => {
    expect(mixed().rows.map(({ id }) => id)).not.toContain("recorder")
    expect(mixed().elsewhere.map(({ id }) => id)).toEqual(["recorder"])
    expect(mixed({ place: "home" }).elsewhere).toEqual([])
  })
})

describe("orders", () => {
  it("orders by a second field where the first is the same, what has none last", () => {
    expect(mixed({}, "about").rows.map(({ id }) => id)).toEqual([
      "h1",
      "p1",
      "m1",
      "h3",
      "h2",
    ])
    const bare: Mixed = { shape: "home", id: "bare", at: 9, about: null }
    expect(mixed({}, "about", [bare, ...MIX]).rows.at(-1)?.id).toBe("bare")
  })

  it("puts a time that can't be read last either way, the rest in order", () => {
    const at = [3, Number.NaN, 1, Number.NaN, 2]
    const records = at.map((each, i) => ({
      id: String(i),
      at: each,
      ms: each,
      refused: false,
    }))
    const TIMED = declareKind<Rec>()({
      ...KIND,
      orders: {
        newest: { label: "Newest", by: (r) => r.at, desc: true },
        oldest: { label: "Oldest", by: (r) => r.at, desc: false },
      },
      order: "newest",
    })
    const by = (order: "newest" | "oldest"): Array<string> =>
      ids(shownOf(TIMED, records, { order, filter: null }, new Set()))
    expect(by("newest")).toEqual(["0", "4", "2", "1", "3"])
    expect(by("oldest")).toEqual(["2", "4", "0", "1", "3"])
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
      "keepHere",
    ])
    expect(
      MANY_DOES.some((does) => /delete|remove|discard|drop/i.test(does))
    ).toBe(false)
  })
})
