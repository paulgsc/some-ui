/** @vitest-environment node */
import { PLACE_WORDS } from "@some-ui/core-utils"
import type { Shown } from "@some-ui/shared"
import { openingView, shownOf } from "@some-ui/shared"
import type { Compartment, Sorted } from "@soundbites/lib/library/compartments"
import type {
  TakeOrder,
  TakePicks,
  TakeRow,
  TakeValues,
} from "@soundbites/lib/library/kind"
import { statusOf, takesKind } from "@soundbites/lib/library/kind"
import type { LibraryTake } from "@soundbites/lib/library/model"
import { LIBRARY_WORDS } from "@soundbites/lib/library/words"
import { describe, expect, it } from "vitest"

const W = LIBRARY_WORDS

const heard = (text: string): LibraryTake["heard"] => ({
  text,
  language: "en",
  model: "small",
  heardAt: "2026-11-30T09:00:00.000Z",
})

const take = (
  id: string,
  recordedAt: string,
  more: Partial<LibraryTake> = {}
): LibraryTake => ({
  id,
  ref: "take:x",
  recordedAt,
  storedAt: "2026-11-30T09:00:00.000Z",
  size: 1000,
  setAsideAt: null,
  heard: heard("words"),
  ...more,
})

/** Hour `n` of one day; a full time stands for itself. */
const at = (when: string): string =>
  when.length === 1 ? `2026-11-16T0${when}:00:00Z` : when

const home = (
  id: string,
  when: string,
  sorted: Partial<Sorted> = {}
): TakeRow => ({
  shape: "home",
  take: take(id, at(when)),
  about: { kind: "here" },
  kind: "here",
  place: "home",
  station: null,
  status: "heard",
  ...sorted,
})

const own = (
  id: string,
  when: string,
  sorted: Partial<Sorted> = {}
): TakeRow => ({
  shape: "own",
  take: {
    id,
    of: "game",
    ref: "",
    recordedAt: at(when),
    place: { at: "phone", why: { says: "going" } },
    audio: () => Promise.resolve(null),
  },
  about: { kind: "here" },
  kind: "bite",
  place: "phone",
  station: null,
  status: "waiting",
  ...sorted,
})

const here = (id: string, when: string): TakeRow => ({
  shape: "here",
  take: {
    id,
    answers: "library",
    durationMs: 1000,
    recordedAt: at(when),
    standing: "current",
    kept: { place: "phone" },
  },
  about: { kind: "here" },
  kind: "here",
  place: "phone",
  station: null,
  status: "waiting",
})

const GAME = { key: "game:401772", label: "49ers vs Rams" }
const WEEK = { key: "interview:2026-w47", label: "Week 47" }

const gap = (when: string): TakeRow => ({
  shape: "gap",
  gap: { key: when, at: at(when), body: when },
  topic: GAME,
})

const STATIONS = ["In the oven", "Cooking", "Canned"]

const shown = (
  rows: ReadonlyArray<TakeRow>,
  over: {
    compartment?: Compartment
    order?: TakeOrder
    picks?: TakePicks
    recorder?: boolean
  } = {}
): Shown<TakeRow, never, TakeValues> =>
  shownOf(
    takesKind({
      compartment: over.compartment ?? "all",
      topics: rows.flatMap(({ topic }) => topic ?? []),
      stations: STATIONS,
      shelf: "Canned",
      recorder: over.recorder ?? false,
    }),
    rows,
    { order: over.order ?? "newest", filter: null, picks: over.picks },
    new Set()
  )

const ids = (
  rows: ReadonlyArray<TakeRow>,
  over?: Parameters<typeof shown>[1]
): ReadonlyArray<string> => shown(rows, over).rows.map(({ id }) => id)

const chips = (
  rows: ReadonlyArray<TakeRow>,
  over?: Parameters<typeof shown>[1]
): ReadonlyArray<string> =>
  shown(rows, over).chips.map(({ label, count }) => `${label} ${String(count)}`)

describe("how a take of home's stands", () => {
  it("says a let go or a delete before anything heard", () => {
    const takes = [
      take("heard", at("4")),
      take("waiting", at("1"), { heard: null }),
      take("silent", at("3"), { heard: heard("  ") }),
      take("aside", at("2"), { setAsideAt: at("5") }),
      take("let-go", at("6"), { status: "recording-let-go" }),
      take("deleted", at("5"), { status: "deleted" }),
    ]
    expect(takes.map(statusOf)).toEqual(takes.map(({ id }) => id))
  })
})

describe("Takes' chips (TAKES3, TAKES20)", () => {
  const ROWS = [
    home("a", "5", { station: "Cooking", topic: WEEK, kind: "interview" }),
    home("b", "4", { station: "Canned", status: "aside" }),
    home("c", "3", { station: "In the oven", status: "silent" }),
    own("d", "2", { topic: GAME }),
  ]

  it("offers where, kind, topic, standing and station, each in its order, and none that shows nothing", () => {
    expect(chips(ROWS)).toEqual([
      `${PLACE_WORDS.phone} 1`,
      `${PLACE_WORDS.home} 3`,
      `${W.kinds.here.many} 2`,
      `${W.kinds.bite.many} 1`,
      `${W.kinds.interview.many} 1`,
      "Week 47 1",
      "49ers vs Rams 1",
      `${W.status.heard} 1`,
      `${W.status.waiting} 1`,
      `${W.status.silent} 1`,
      `${W.status.aside} 1`,
      "In the oven 1",
      "Cooking 1",
      "Canned 1",
    ])
  })

  it("offers kinds in All alone", () => {
    expect(chips([ROWS[3]!], { compartment: "bite" })).not.toContain(
      `${W.kinds.bite.many} 1`
    )
  })

  it("folds the shelf's takes under the rest until a station is picked (C424)", () => {
    const folds = (picks?: TakePicks): ReadonlyArray<string | null> =>
      shown(ROWS, { picks }).rows.map(({ fold }) => fold)
    expect(folds()).toEqual([null, "Canned", null, null])
    expect(folds({ station: "Canned" })).toEqual([null])
  })

  it("counts a take recorded here where the recorder lists it, and lists it where there is none", () => {
    const rows = [...ROWS, here("e", "6")]
    expect(chips(rows, { recorder: true })[0]).toBe(`${PLACE_WORDS.phone} 2`)
    expect(ids(rows, { recorder: true })).not.toContain("e")
    expect(ids(rows)[0]).toBe("e")
  })
})

describe("Takes' orders", () => {
  it("opens newest first, and orders oldest first or by what each is about, those about nothing last", () => {
    const rows = [
      home("week", "2", { topic: WEEK }),
      home("game-old", "1", { topic: GAME }),
      home("nothing", "5"),
      own("game-new", "3", { topic: GAME }),
    ]
    const kind = takesKind({
      compartment: "all",
      topics: [],
      stations: [],
      shelf: null,
      recorder: false,
    })
    expect(openingView(kind)).toEqual({ order: "newest", filter: null })
    expect(ids(rows)).toEqual(["nothing", "game-new", "week", "game-old"])
    expect(ids(rows, { order: "oldest" })).toEqual([
      "game-old",
      "week",
      "game-new",
      "nothing",
    ])
    expect(ids(rows, { order: "topic" })).toEqual([
      "game-new",
      "game-old",
      "week",
      "nothing",
    ])
  })

  it("places what a topic holds with no take by when it was, after a take of its moment, in every order", () => {
    const rows = [
      home("4", "4", { topic: GAME }),
      home("1", "1", { topic: GAME }),
      ...["2", "5", "0", "4"].map(gap),
    ]
    const picks = { topic: GAME }
    const newest = ["gap:5", "4", "gap:4", "gap:2", "1", "gap:0"]
    expect(ids(rows, { picks })).toEqual(newest)
    expect(ids(rows, { picks, order: "topic" })).toEqual(newest)
    expect(ids(rows, { picks, order: "oldest" })).toEqual([
      "gap:0",
      "1",
      "gap:2",
      "4",
      "gap:4",
      "gap:5",
    ])
    expect(shown(rows, { picks }).total).toBe(2)
  })

  it("orders by the instant, whatever fraction each time is written with", () => {
    expect(
      ids([
        gap("2026-10-23T01:10:00Z"),
        home("said", "2026-10-23T01:10:00.500Z", { topic: GAME }),
      ])
    ).toEqual(["said", "gap:2026-10-23T01:10:00Z"])
  })
})

describe("many takes at once", () => {
  it("offers nothing to do to them yet, and never a delete", () => {
    const kind = takesKind({
      compartment: "all",
      topics: [],
      stations: [],
      shelf: null,
      recorder: true,
    })
    expect(Object.keys(kind.acts)).toEqual([])
    expect(kind.deletes).toBeUndefined()
  })
})
