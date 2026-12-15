import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import type { Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { HUES } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import { refusalsOf, treeBodyOf, versionRecord } from "@/lib/clock/mode-schema"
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
        id: "gym",
        name: "The gym",
        glyph: "tools",
        hue: "orange",
        kind: "other",
      }),
    ],
    [
      "a routine added, with its steps",
      add(SEED, "work", {
        id: "close",
        name: "Closing up",
        glyph: "moon",
        hue: "violet",
        routine: true,
        cycle: [
          {
            id: "lock",
            name: "Locking up",
            glyph: "tools",
            hue: "red",
            kind: "work",
          },
          {
            id: "note",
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
            id: `x${String(i)}`,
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
        id: "class",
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

describe("MS3: over a family of edits, every version taken keeps every earlier path readable", () => {
  it("walks two hundred random edits from the seed", () => {
    const next = random(7)
    const pick = <T>(xs: ReadonlyArray<T>): T => {
      const x = xs[Math.floor(next() * xs.length)]
      if (x === undefined) throw new Error("empty")
      return x
    }
    const seedTasks = SEED_TREE.tasks
    let held = SEED
    let taken = 0
    for (let i = 0; i < 200; i++) {
      const tree = treeOf(held)
      const path = pick([...tree.tasks, ...tree.ringOf(null)])
      const hue: Hue = pick(HUES)
      const edit = pick([
        (n: TreeNode): TreeNode => ({ ...n, name: `${n.name}.` }),
        (n: TreeNode): TreeNode => ({ ...n, hue }),
        (n: TreeNode): TreeNode => ({ ...n, hidden: true }),
        (n: TreeNode): TreeNode =>
          n.cycle === undefined
            ? n
            : {
                ...n,
                cycle: [
                  ...n.cycle,
                  {
                    id: `n${String(i)}`,
                    name: `New ${String(i)}`,
                    glyph: "pin",
                    hue,
                    kind: "other",
                  },
                ],
              },
        (): null => null,
      ])
      const candidate = at(held, path, edit)
      if (refusalsOf(held, candidate).length > 0) continue
      taken += 1
      held = candidate
      const now = treeOf(held)
      for (const t of seedTasks) {
        expect(now.taskOfPath(t)).toBe(t)
        expect(now.kindOf(t)).toBe(SEED_TREE.kindOf(t))
      }
      expect(now.taskOfPath("home/wake")).toBe("home/wake/in-bed")
    }
    expect(taken).toBeGreaterThan(20)
  })
})

describe("MS4: the fold holds the newest version the rules take", () => {
  const hidden = at(SEED, "home/clean", (n) => ({ ...n, hidden: true }))
  const renamed = at(hidden, "home/eat", (n) => ({ ...n, name: "Meals" }))
  const broken = at(renamed, "home/clean", () => null)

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
    expect(policyOf(known).modes).toBe(known.modes)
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
    { k: "newer" },
    { k: "no-name" },
    { k: "same-hue", hue: "blue", names: ["Working", "A break"] },
    { k: "full", under: null },
    { k: "full", under: "Home" },
    { k: "practice", name: "A class" },
    { k: "empty", name: "Getting ready for bed" },
    { k: "kept", name: "Cleaning" },
    { k: "kind", name: "Cleaning", was: "other" },
    { k: "was" },
    { k: "anchor", name: "Leisure" },
  ]

  it("names no machinery", () => {
    expect(
      all.map(MODE_WORDS.refused).filter((s) => MACHINERY.test(s))
    ).toEqual([])
  })

  it("says two blues can't sit side by side, and offers the way out where there is one", () => {
    expect(MODE_WORDS.refused(all[2] ?? { k: "newer" })).toContain(
      "Two blues can't sit side by side."
    )
    expect(MODE_WORDS.refused({ k: "anchor", name: "Leisure" })).toBe(
      "Clock plans with Leisure, so it stays. You can rename it or change its icon."
    )
    expect(
      MODE_WORDS.refused({ k: "kind", name: "Cleaning", was: "other" })
    ).toContain("Add a new one and hide this one.")
  })
})
