import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import type { Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { HUES } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import {
  keepsAfter,
  readable,
  refusalsOf,
  treeBodyOf,
  versionRecord,
  withSeed,
} from "@/lib/clock/mode-schema"
import { SEED } from "@/lib/clock/mode-seed"
import { MODE_WORDS } from "@/lib/clock/mode-words"
import { SEED_TREE, treeOf } from "@/lib/clock/modes"
import type { ClockRecord, ModesBody } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { policyOf } from "@/lib/clock/tune"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

const AT = "2026-12-15T09:00:00.000Z"
const STAMP = { id: "t1", at: AT, now: 1_000 * 1440 + 540 }

/** `body` with the node at `path` changed by `edit` (null: taken away). */
function at(
  body: TreeBody,
  path: string,
  edit: (n: TreeNode) => TreeNode | null
): TreeBody {
  const [head, ...rest] = path.split("/")
  const walk = (
    ring: ReadonlyArray<TreeNode>,
    id: string | undefined,
    below: ReadonlyArray<string>
  ): ReadonlyArray<TreeNode> =>
    ring.flatMap((n) => {
      if (n.id !== id) return [n]
      if (below.length === 0) {
        const out = edit(n)
        return out === null ? [] : [out]
      }
      const [next, ...more] = below
      return [{ ...n, cycle: walk(n.cycle ?? [], next, more) }]
    })
  return { ...body, places: walk(body.places, head, rest) }
}

/** `body` with `node` added at the end of the ring under `path`. */
const add = (body: TreeBody, path: string, node: TreeNode): TreeBody =>
  at(body, path, (n) => ({ ...n, cycle: [...(n.cycle ?? []), node] }))

const kinds = (r: ReadonlyArray<Refusal>): ReadonlyArray<string> =>
  r.map((x) => x.k)

const modes = (id: string, body: ModesBody, recordedAt = AT): ClockRecord => ({
  id,
  kind: "modes",
  day: 1_000,
  recordedAt,
  body,
})

describe("MS1: an edit from the basket that keeps the rules is taken (#3965)", () => {
  it.each<[string, TreeBody]>([
    ["the seed itself", SEED],
    ["a rename", at(SEED, "home/clean", (n) => ({ ...n, name: "Tidying" }))],
    [
      "an anchor renamed",
      at(SEED, "home/leisure", (n) => ({ ...n, name: "Free time" })),
    ],
    ["a new icon", at(SEED, "home/eat", (n) => ({ ...n, glyph: "cup" }))],
    ["a new colour", at(SEED, "car", (n) => ({ ...n, hue: "teal" }))],
    ["a hidden mode", at(SEED, "home/clean", (n) => ({ ...n, hidden: true }))],
    [
      "a mode added under a place",
      add(SEED, "out", {
        id: "gym.t1",
        name: "The gym",
        glyph: "tools",
        hue: "orange",
        kind: "other",
      }),
    ],
    [
      "a routine added, with its steps",
      add(SEED, "work", {
        id: "close.t1",
        name: "Closing up",
        glyph: "moon",
        hue: "violet",
        routine: true,
        cycle: [
          {
            id: "lock.t1",
            name: "Locking up",
            glyph: "tools",
            hue: "red",
            kind: "work",
          },
          {
            id: "note.t1",
            name: "Notes",
            glyph: "book",
            hue: "green",
            kind: "work",
          },
        ],
      }),
    ],
    [
      "a reorder that keeps neighbours apart",
      at(SEED, "work", (n) => ({
        ...n,
        cycle: [...(n.cycle ?? [])].reverse(),
      })),
    ],
  ])("%s", (_, next) => {
    expect(refusalsOf(SEED, next)).toEqual([])
  })

  it("takes an edit of a mode a newer seed added, though its id has no mark", () => {
    // The tree the owner edits is the one they see: today's seed may hold a
    // mode this test's seed lacks, kept without the owner's mark.
    const newer = add(SEED, "out", {
      id: "gym",
      name: "The gym",
      glyph: "tools",
      hue: "orange",
      kind: "other",
    })
    const renamed = at(newer, "out/gym", (n) => ({ ...n, name: "Gym" }))
    expect(refusalsOf(newer, renamed)).toEqual([])
    expect(kinds(refusalsOf(SEED, newer))).toEqual(["shape"])
  })
})

describe("MS2: an edit that breaks a rule is refused, saying which", () => {
  const blue = { glyph: "book", hue: "blue" } as const
  it.each<[string, TreeBody, string]>([
    [
      "two blues side by side",
      at(SEED, "work/break", (n) => ({ ...n, hue: "blue" })),
      "same-hue",
    ],
    [
      "a thirteenth on a ring",
      Array.from({ length: 10 }, (_, i) => i).reduce(
        (b, i) =>
          add(b, "home", {
            id: `x.${String(i)}`,
            name: `More ${String(i)}`,
            glyph: "pin",
            hue: i % 2 === 0 ? "red" : "green",
            kind: "other",
          }),
        SEED
      ),
      "full",
    ],
    [
      "a nameless mode",
      at(SEED, "home/clean", (n) => ({ ...n, name: "  " })),
      "no-name",
    ],
    [
      "practice somewhere else",
      add(SEED, "out", {
        id: "class.t1",
        name: "A class",
        ...blue,
        kind: "practice",
      }),
      "practice",
    ],
    ["a mode taken away", at(SEED, "home/clean", () => null), "kept"],
    [
      "a mode moved to another place",
      add(
        at(SEED, "home/clean", () => null),
        "work",
        {
          id: "clean",
          name: "Cleaning",
          glyph: "broom",
          hue: "teal",
          kind: "other",
        }
      ),
      "kept",
    ],
    [
      "a task's kind changed",
      at(SEED, "home/clean", (n) => ({ ...n, kind: "rest" })),
      "kind",
    ],
    [
      "every step of a routine hidden, the routine still on the dial",
      at(SEED, "home/sleep/prepare", (n) => ({
        ...n,
        cycle: (n.cycle ?? []).map((c) => ({ ...c, hidden: true as const })),
      })),
      "empty",
    ],
    [
      "an old path read anew",
      { ...SEED, was: { "home/wake": "home/wake/wash" } },
      "was",
    ],
    [
      "a task Clock plans with hidden",
      at(SEED, "home/leisure", (n) => ({ ...n, hidden: true })),
      "anchor",
    ],
    [
      "a place Clock plans with hidden",
      at(SEED, "work", (n) => ({ ...n, hidden: true })),
      "anchor",
    ],
    [
      "a task made a mode with modes under it",
      at(SEED, "home/clean", ({ kind: _, ...n }) => ({
        ...n,
        cycle: [
          {
            id: "floor.t1",
            name: "Floors",
            glyph: "broom",
            hue: "red",
            kind: "other",
          },
        ],
      })),
      "kind",
    ],
    [
      "a mode made a task, its tasks gone",
      at(SEED, "work", ({ cycle: _, ...n }) => ({ ...n, kind: "work" })),
      "kept",
    ],
    [
      "a name past 64",
      at(SEED, "home/clean", (n) => ({ ...n, name: "x".repeat(65) })),
      "long-name",
    ],
    [
      "two of one id on a ring",
      add(SEED, "out", {
        id: "errand",
        name: "Another",
        glyph: "pin",
        hue: "red",
        kind: "other",
      }),
      "shape",
    ],
    [
      "a new task with no kind",
      add(SEED, "out", { id: "gym.t1", name: "Gym", glyph: "pin", hue: "red" }),
      "shape",
    ],
    [
      "an id with a slash",
      add(SEED, "out", {
        id: "a/b",
        name: "Gym",
        glyph: "pin",
        hue: "red",
        kind: "other",
      }),
      "shape",
    ],
    [
      "a task that keeps its kind and holds others",
      at(SEED, "home/clean", (n) => ({
        ...n,
        cycle: [
          { id: "f.t1", name: "F", glyph: "pin", hue: "red", kind: "other" },
        ],
      })),
      "shape",
    ],
    [
      "a routine task",
      at(SEED, "home/clean", (n) => ({ ...n, routine: true })),
      "shape",
    ],
    [
      "a mode added without the owner's mark, which a later seed could take up",
      add(SEED, "out", {
        id: "gym",
        name: "Gym",
        glyph: "pin",
        hue: "red",
        kind: "other",
      }),
      "shape",
    ],
    [
      "a mode with tasks under it among a routine's steps (Codex on #3968)",
      add(SEED, "home/wake", {
        id: "exercise.t1",
        name: "Exercise",
        glyph: "tools",
        hue: "green",
        cycle: [
          {
            id: "stretch.t1",
            name: "Stretch",
            glyph: "pin",
            hue: "red",
            kind: "other",
          },
        ],
      }),
      "routine",
    ],
    [
      "a hidden mode with an empty ring",
      add(SEED, "out", {
        id: "gym.t1",
        name: "Gym",
        glyph: "pin",
        hue: "red",
        hidden: true,
        cycle: [],
      }),
      "shape",
    ],
  ])("%s", (_, next, k) => {
    expect(kinds(refusalsOf(SEED, next))).toContain(k)
    expect(versionRecord(SEED, next, STAMP).k).toBe("refused")
  })

  it("reads a word this phone's basket lacks as a newer phone's version", () => {
    const newer: ModesBody = SEED
    const odd = {
      ...newer,
      places: newer.places.map((p) =>
        p.id === "car" ? { ...p, glyph: "rocket" } : p
      ),
    }
    expect(treeBodyOf(odd)).toBeNull()
    expect(treeBodyOf(SEED)).toEqual(SEED)
  })
})

/** A small random number source, the same each run. */
function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648
    return s / 2_147_483_648
  }
}

describe("MS3: over a family of edits, every version taken keeps every path it has had readable", () => {
  it("walks four hundred random edits from the seed, each saved one read back as kept", () => {
    const next = random(7)
    const pick = <T>(xs: ReadonlyArray<T>): T => {
      const x = xs[Math.floor(next() * xs.length)]
      if (x === undefined) throw new Error("empty")
      return x
    }
    const leaf = (i: number, hue: Hue): TreeNode => ({
      id: `n.${String(i)}`,
      name: `New ${String(i)}`,
      glyph: "pin",
      hue,
      kind: "other",
    })
    /** Every task each version taken has had, with its kind. */
    const had = new Map(SEED_TREE.tasks.map((t) => [t, SEED_TREE.kindOf(t)]))
    let held = SEED
    let taken = 0
    const refused = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const tree = treeOf(held)
      const path = pick([
        ...tree.tasks,
        ...tree.ringOf(null),
        ...tree.ringOf(null).flatMap(tree.ringOf),
      ])
      const hue: Hue = pick(HUES)
      const edit = pick<(n: TreeNode) => TreeNode | null>([
        (n: TreeNode): TreeNode | null => ({ ...n, name: `${n.name}.` }),
        (n: TreeNode): TreeNode | null => ({ ...n, hue }),
        (n: TreeNode): TreeNode | null => ({ ...n, hidden: true }),
        (n: TreeNode): TreeNode | null =>
          n.cycle === undefined
            ? n
            : { ...n, cycle: [...n.cycle, leaf(i, hue)] },
        (n: TreeNode): TreeNode | null =>
          n.cycle === undefined
            ? n
            : {
                ...n,
                cycle: [
                  ...n.cycle,
                  {
                    id: `m.${String(i)}`,
                    name: `Mode ${String(i)}`,
                    glyph: "book",
                    hue,
                    cycle: [leaf(i, "green")],
                  },
                ],
              },
        (n: TreeNode): TreeNode | null =>
          n.cycle === undefined ? n : { ...n, cycle: [...n.cycle].reverse() },
        (n: TreeNode): TreeNode | null =>
          n.kind === undefined
            ? n
            : { ...n, kind: n.kind === "rest" ? "other" : "rest" },
        ({ kind: _, ...n }: TreeNode): TreeNode | null => ({
          ...n,
          cycle: [leaf(i, hue)],
        }),
        (): null => null,
      ])
      const candidate = at(held, path, edit)
      const made = versionRecord(held, candidate, {
        ...STAMP,
        id: `v${String(i)}`,
      })
      if (made.k === "refused") {
        for (const r of made.refusals) refused.add(r.k)
        continue
      }
      expect(isClockRecord(made.record)).toBe(true)
      taken += 1
      held = candidate
      const now = treeOf(held)
      for (const [t, kind] of had) {
        expect(now.taskOfPath(t)).toBe(t)
        expect(now.kindOf(t)).toBe(kind)
      }
      for (const t of now.tasks) if (!had.has(t)) had.set(t, now.kindOf(t))
      expect(now.taskOfPath("home/wake")).toBe("home/wake/in-bed")
    }
    expect(taken).toBeGreaterThan(40)
    // The walk tried each way of losing the record, and each was refused.
    for (const k of ["kept", "kind", "anchor"]) expect(refused).toContain(k)
  })
})

describe("MS4: the fold holds the newest version the rules take", () => {
  const hidden = at(SEED, "home/clean", (n) => ({ ...n, hidden: true }))
  const renamed = add(
    at(hidden, "home/eat", (n) => ({ ...n, name: "Meals" })),
    "out",
    {
      id: "gym.t1",
      name: "The gym",
      glyph: "tools",
      hue: "orange",
      kind: "other",
    }
  )
  // A mode the owner made, taken away: no seed puts it back.
  const broken = at(renamed, "out/gym.t1", () => null)

  it("reads the seed while none is saved, and policy is the base itself", () => {
    const known = fold([])
    expect(known.modes).toBe(SEED_TREE)
    expect(policyOf(known).modes).toBe(SEED_TREE)
  })

  it("holds each version saved in turn, and leaves one that breaks a rule unread", () => {
    const known = fold([
      modes("a", hidden, "2026-12-15T09:00:00.000Z"),
      modes("b", renamed, "2026-12-15T10:00:00.000Z"),
      modes("c", broken, "2026-12-15T11:00:00.000Z"),
    ])
    expect(known.modes.nameOf("home/eat")).toBe("Meals")
    expect(known.modes.ringOf("home")).not.toContain("home/clean")
    expect(known.modes.ringOf("out")).toContain("out/gym.t1")
    expect(policyOf(known).modes).toBe(known.modes)
  })

  it("reads a version saved before the seed grew, with what the seed grew added (#3963)", () => {
    // Saved by a Clock before My projects, with Eating renamed.
    const older = at(
      at(SEED, "home/projects", () => null),
      "home/eat",
      (n) => ({ ...n, name: "Meals" })
    )
    expect(kinds(refusalsOf(SEED, older))).toContain("kept")
    const known = fold([modes("old", older)])
    expect(known.modes.nameOf("home/eat")).toBe("Meals")
    expect(known.modes.ringOf("home")).toContain("home/projects")
    expect(withSeed(SEED)).toEqual(SEED)
  })

  it("reads a routine the seed grew a mode with modes under as a mode, keeping the version (review on #3968)", () => {
    // Work made a routine of its tasks; a later seed adds a mode with its
    // own ring under Work.
    const saved = at(SEED, "work", (n) => ({ ...n, routine: true }))
    expect(refusalsOf(SEED, saved)).toEqual([])
    const later = add(SEED, "work", {
      id: "meet",
      name: "Meetings",
      glyph: "pin",
      hue: "teal",
      cycle: [
        { id: "call", name: "Calls", glyph: "pin", hue: "red", kind: "work" },
      ],
    })
    const view = withSeed(saved, later)
    expect(readable(view)).toBe(true)
    const work = treeOf(view)
    expect(work.isRoutine("work")).toBe(false)
    expect(work.ringOf("work")).toContain("work/meet")
    // Grafted a task only, it stays a routine.
    const task = add(SEED, "work", {
      id: "lunch",
      name: "Lunch",
      glyph: "cup",
      hue: "teal",
      kind: "work",
    })
    expect(treeOf(withSeed(saved, task)).isRoutine("work")).toBe(true)
  })

  it("reads a version whose own mode took an id the seed took up since, as the owner made it", () => {
    // Saved before My projects, with a "projects" of the owner's own.
    const older = add(
      at(
        at(SEED, "home/projects", () => null),
        "home/eat",
        (n) => ({ ...n, name: "Meals" })
      ),
      "out",
      {
        id: "gym.t1",
        name: "The gym",
        glyph: "tools",
        hue: "orange",
        kind: "other",
      }
    )
    const own = at(older, "home", (n) => ({
      ...n,
      cycle: [
        ...(n.cycle ?? []),
        {
          id: "projects",
          name: "Side projects",
          glyph: "code",
          hue: "violet",
          kind: "leisure",
        },
      ],
    }))
    const known = fold([modes("own", own)])
    expect(known.modes.nameOf("home/eat")).toBe("Meals")
    expect(known.modes.nameOf("home/projects")).toBe("Side projects")
    expect(known.modes.kindOf("home/projects")).toBe("leisure")
    expect(known.modes.isTask("out/gym.t1")).toBe(true)
  })

  it("reads each saved version against the one saved before it, not against what today's seed adds (Codex on #3968)", () => {
    // Both saved before My projects; the second adds the owner's own.
    const a = at(
      at(SEED, "home/projects", () => null),
      "home/eat",
      (n) => ({ ...n, name: "Meals" })
    )
    const b = at(a, "home", (n) => ({
      ...n,
      cycle: [
        ...(n.cycle ?? []),
        {
          id: "projects",
          name: "Side projects",
          glyph: "code",
          hue: "violet",
          kind: "leisure",
        },
      ],
    }))
    const known = fold([
      modes("a", a, "2026-12-15T09:00:00.000Z"),
      modes("b", b, "2026-12-15T10:00:00.000Z"),
    ])
    expect(known.modes.nameOf("home/projects")).toBe("Side projects")
    expect(known.modes.kindOf("home/projects")).toBe("leisure")
    expect(known.modes.nameOf("home/eat")).toBe("Meals")
  })

  it("leaves unread a version a reader can't read safely, the one before holding", () => {
    // Every step of a routine on the dial hidden: its ring would open empty.
    const emptied = at(SEED, "home/sleep/prepare", (n) => ({
      ...n,
      cycle: (n.cycle ?? []).map((c) => ({ ...c, hidden: true as const })),
    }))
    const renamed = at(SEED, "home/eat", (n) => ({ ...n, name: "Meals" }))
    const known = fold([
      modes("a", renamed, "2026-12-15T09:00:00.000Z"),
      modes(
        "b",
        at(emptied, "home/eat", (n) => ({ ...n, name: "Meals" })),
        "2026-12-15T10:00:00.000Z"
      ),
    ])
    expect(known.modes.ringOf("home/sleep/prepare")).toHaveLength(4)
    expect(known.modes.nameOf("home/eat")).toBe("Meals")
  })

  it("reads a version an edit's rules would refuse today, as it was saved", () => {
    // Two blues side by side: refused as an edit, and still read once kept.
    const blues = at(SEED, "work/break", (n) => ({ ...n, hue: "blue" }))
    expect(kinds(refusalsOf(SEED, blues))).toContain("same-hue")
    expect(keepsAfter(SEED, blues) && readable(withSeed(blues))).toBe(true)
    expect(fold([modes("b", blues)]).modes.hueOf("work/break")).toBe("blue")
  })

  it("reads a task dialled before it was hidden as it was", () => {
    const known = fold([
      {
        id: "m",
        kind: "mode",
        day: 1_000,
        recordedAt: AT,
        body: {
          path: "home/clean",
          from: 1_440_000,
          until: 1_440_030,
          via: "dial",
          recordedAt: 1_440_000,
          seq: 0,
        },
      },
      modes("a", hidden),
    ])
    expect(known.happened.checkIns.at(0)).toMatchObject({
      mode: "home/clean",
      kind: "other",
    })
    expect(known.modes.nameOf("home/clean")).toBe("Cleaning")
  })
})

describe("MS5: a kept version reads back as home holds it (paulgsc/server#1520)", () => {
  it("keeps the seed as a version", () => {
    const made = versionRecord(
      SEED,
      at(SEED, "car", (n) => ({ ...n, name: "In the car" })),
      STAMP
    )
    expect(made.k).toBe("record")
    if (made.k === "record") expect(isClockRecord(made.record)).toBe(true)
  })

  const node = (over: Record<string, unknown>): unknown => ({
    id: "car",
    name: "Driving",
    glyph: "car",
    hue: "red",
    kind: "drive",
    ...over,
  })
  const kept = (
    places: unknown,
    extra: Record<string, unknown> = {}
  ): unknown => ({
    id: "t",
    kind: "modes",
    day: 1_000,
    recordedAt: AT,
    body: { v: 1, places, was: {}, ...extra },
  })

  it.each<[string, unknown]>([
    ["no places", kept([])],
    ["two of one id", kept([node({}), node({})])],
    ["an id with a slash", kept([node({ id: "car/park" })])],
    ["a path past 64", kept([node({ id: "c".repeat(65) })])],
    ["a leaf with no kind", kept([node({ kind: undefined })])],
    ["a kind and a ring", kept([node({ cycle: [node({})] })])],
    ["a routine leaf", kept([node({ routine: true })])],
    ["hidden false", kept([node({ hidden: false })])],
    ["a field home refuses", kept([node({ note: "x" })])],
    ["an empty ring", kept([node({ kind: undefined, cycle: [] })])],
    ["another version", kept([node({})], { v: 2 })],
    ["a body field home refuses", kept([node({})], { note: "x" })],
  ])("refuses %s", (_, value) => {
    expect(isClockRecord(value)).toBe(false)
  })

  it("takes 32 levels and refuses 33, as home does", () => {
    const chain = (levels: number): unknown =>
      Array.from({ length: levels - 1 }).reduce<unknown>(
        (inner) => ({
          id: "a",
          name: "A",
          glyph: "pin",
          hue: "red",
          cycle: [inner],
        }),
        { id: "a", name: "A", glyph: "pin", hue: "red", kind: "other" }
      )
    expect(isClockRecord(kept([chain(32)]))).toBe(true)
    expect(isClockRecord(kept([chain(33)]))).toBe(false)
  })
})

describe("MS6: a refusal says what can't be done, in the owner's words", () => {
  const all: ReadonlyArray<Refusal> = [
    { k: "no-name" },
    { k: "long-name", name: "x".repeat(65) },
    { k: "long-name", name: "👨‍👩‍👧".repeat(40) },
    { k: "shape" },
    { k: "same-hue", hue: "blue", names: ["Working", "A break"] },
    { k: "full", under: null },
    { k: "full", under: "Home" },
    { k: "practice", name: "A class" },
    { k: "routine", name: "Getting up" },
    { k: "empty", name: "Getting ready for bed" },
    { k: "kept", name: "Cleaning" },
    { k: "kind", name: "Cleaning", was: "other", ring: false },
    { k: "kind", name: "Cleaning", was: "other", ring: true },
    { k: "was" },
    { k: "anchor", name: "Leisure" },
  ]

  it("never cuts a character in two when it shows a long name", () => {
    const said = MODE_WORDS.refused({ k: "long-name", name: "👨‍👩‍👧".repeat(40) })
    expect(said.startsWith(`“${"👨‍👩‍👧".repeat(12)}…”`)).toBe(true)
  })

  it("names no machinery", () => {
    expect(
      all.map(MODE_WORDS.refused).filter((s) => MACHINERY.test(s))
    ).toEqual([])
  })

  it("says two blues can't sit side by side, and offers the way out where there is one", () => {
    expect(
      MODE_WORDS.refused({
        k: "same-hue",
        hue: "blue",
        names: ["Working", "A break"],
      })
    ).toContain("Two blues can't sit side by side.")
    expect(MODE_WORDS.refused({ k: "anchor", name: "Leisure" })).toBe(
      "Clock plans with Leisure, so it stays. You can rename it or change its icon."
    )
    expect(
      MODE_WORDS.refused({
        k: "kind",
        name: "Cleaning",
        was: "other",
        ring: false,
      })
    ).toContain("Add a new one and hide this one.")
    expect(
      MODE_WORDS.refused({
        k: "kind",
        name: "Cleaning",
        was: "other",
        ring: true,
      })
    ).toContain("is a task, so it can't hold others")
  })
})
