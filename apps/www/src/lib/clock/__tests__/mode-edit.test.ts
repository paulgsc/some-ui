/**
 * The owner's edits to their tree of modes (#3965): each does what it says
 * to the node it names and nothing else, a mode is added with its first
 * task, so no edit leaves a ring with nothing on it, and an id the editor
 * makes carries the owner's mark.
 */
import { describe, expect, it } from "vitest"

import type { TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { GLYPHS, HUES } from "@/lib/clock/mode-basket"
import type { Edit } from "@/lib/clock/mode-edit"
import {
  ADDED_KINDS,
  ownedId,
  reached,
  ringAt,
  step,
} from "@/lib/clock/mode-edit"
import { OWNERS_MARK, refusalsOf } from "@/lib/clock/mode-schema"
import { SEED } from "@/lib/clock/mode-seed"

const node = (body: TreeBody, path: string): TreeNode | undefined => {
  const at = path.split("/")
  return ringAt(body, at.slice(0, -1))?.find((n) => n.id === at.at(-1))
}

const ids = (body: TreeBody, under: string): ReadonlyArray<string> =>
  (ringAt(body, under === "" ? [] : under.split("/")) ?? []).map((n) => n.id)

describe("ME1: each edit changes the node it names, and the rest stays", () => {
  it("renames, re-icons and recolours", () => {
    let body = step(SEED, { k: "rename", at: ["home", "clean"], name: "Tidy" })
    body = step(body, { k: "glyph", at: ["home", "clean"], glyph: "cup" })
    body = step(body, { k: "hue", at: ["car"], hue: "teal" })
    expect(node(body, "home/clean")).toMatchObject({
      name: "Tidy",
      glyph: "cup",
    })
    expect(node(body, "car")?.hue).toBe("teal")
    expect(node(body, "home/eat")).toEqual(node(SEED, "home/eat"))
    expect(refusalsOf(SEED, body)).toEqual([])
  })

  it("moves to a place on its ring, the ends stopping it, and taken twice lands once", () => {
    const work = ids(SEED, "work")
    const move = { k: "move", at: ["work", work[0] ?? ""], to: 1 } as const
    const later = step(SEED, move)
    expect(ids(later, "work")).toEqual([work[1], work[0], ...work.slice(2)])
    expect(step(later, move)).toEqual(later)
    expect(step(SEED, { ...move, to: -1 })).toEqual(SEED)
    const places = ids(SEED, "")
    expect(
      step(SEED, { k: "move", at: [places.at(-1) ?? ""], to: places.length })
    ).toEqual(SEED)
  })

  it("hides, and shows again", () => {
    const hidden = step(SEED, {
      k: "hide",
      at: ["home", "clean"],
      hidden: true,
    })
    expect(node(hidden, "home/clean")?.hidden).toBe(true)
    expect(refusalsOf(SEED, hidden)).toEqual([])
    const shown = step(hidden, {
      k: "hide",
      at: ["home", "clean"],
      hidden: false,
    })
    expect(shown).toEqual(SEED)
  })

  it("changes nothing at a path the tree lacks", () => {
    expect(
      step(SEED, { k: "rename", at: ["home", "nope"], name: "X" })
    ).toEqual(SEED)
    expect(step(SEED, { k: "hide", at: [], hidden: true })).toEqual(SEED)
  })
})

describe("ME2: an add puts a task, or a mode with its first task, at the end of the ring shown", () => {
  const look = { name: "The gym", glyph: "tools", hue: "orange" } as const

  it("adds a task under a mode", () => {
    const body = step(SEED, {
      k: "add-task",
      under: ["out"],
      id: ownedId("abc123xyz"),
      look,
      kind: "leisure",
    })
    expect(ids(body, "out").at(-1)).toBe(`abc123${OWNERS_MARK}`)
    expect(refusalsOf(SEED, body)).toEqual([])
  })

  it("adds a mode as a place, holding its first task", () => {
    const body = step(SEED, {
      k: "add-mode",
      under: [],
      id: ownedId("gymgym"),
      // Beside Out (green) and, wrapping, Home (orange).
      look: { ...look, hue: "violet" },
      first: { id: ownedId("liftsx"), name: "Lifting", kind: "leisure" },
    })
    const gym = node(body, `gymgym${OWNERS_MARK}`)
    expect(gym?.cycle).toEqual([
      {
        id: `liftsx${OWNERS_MARK}`,
        name: "Lifting",
        glyph: "tools",
        hue: "violet",
        kind: "leisure",
      },
    ])
    expect(refusalsOf(SEED, body)).toEqual([])
  })

  it("never adds under a task", () => {
    expect(
      step(SEED, {
        k: "add-task",
        under: ["car"],
        id: ownedId("abcdef"),
        look,
        kind: "other",
      })
    ).toEqual(SEED)
  })

  it("offers no kind the basket keeps for itself", () => {
    expect(ADDED_KINDS).not.toContain("practice")
    expect(ADDED_KINDS).not.toContain("unknown")
  })
})

describe("ME4: a screen open on a ring an edit took away falls back to the nearest one left", () => {
  it("reaches the ring itself, a mode above it, or the places", () => {
    expect(reached(SEED, ["home", "sleep"])).toEqual(["home", "sleep"])
    expect(reached(SEED, ["out", "gone.ab", "deeper"])).toEqual(["out"])
    expect(reached(SEED, ["gone.ab"])).toEqual([])
    // A task holds no ring: its parent's ring is the one shown.
    expect(reached(SEED, ["home", "clean"])).toEqual(["home"])
  })
})

/** A small seeded generator, so a failing walk is the same walk again. */
function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648
    return s / 2_147_483_648
  }
}

/** Every path to a node with a ring, the places' ring as []. */
function rings(body: TreeBody): ReadonlyArray<ReadonlyArray<string>> {
  const out: Array<ReadonlyArray<string>> = [[]]
  const walk = (
    ring: ReadonlyArray<TreeNode>,
    at: ReadonlyArray<string>
  ): void => {
    for (const n of ring)
      if (n.cycle !== undefined) {
        out.push([...at, n.id])
        walk(n.cycle, [...at, n.id])
      }
  }
  walk(body.places, [])
  return out
}

/** Whether no ring in `body` is empty, as home asks (paulgsc/server#1520). */
const noneEmpty = (body: TreeBody): boolean =>
  body.places.length > 0 &&
  rings(body).every((at) => (ringAt(body, at)?.length ?? 0) > 0)

describe("ME3: no walk of the editor's edits leaves a ring empty, or an id without the mark", () => {
  it("walks three hundred edits from the seed", () => {
    const next = random(3965)
    const pick = <T>(xs: ReadonlyArray<T>): T => {
      const x = xs[Math.floor(next() * xs.length)]
      if (x === undefined) throw new Error("empty pick")
      return x
    }
    let body = SEED
    for (let i = 0; i < 300; i++) {
      const under = pick(rings(body))
      const ring = ringAt(body, under) ?? []
      const at = [...under, pick(ring).id]
      const look = {
        name: `M${String(i)}`,
        glyph: pick(GLYPHS),
        hue: pick(HUES),
      }
      const edits: ReadonlyArray<Edit> = [
        { k: "rename", at, name: `N${String(i)}` },
        { k: "glyph", at, glyph: pick(GLYPHS) },
        { k: "hue", at, hue: pick(HUES) },
        { k: "move", at, to: Math.floor(next() * (ring.length + 1)) - 1 },
        { k: "hide", at, hidden: next() < 0.5 },
        {
          k: "add-task",
          under,
          id: ownedId(`t${String(i)}xxxxx`),
          look,
          kind: pick(ADDED_KINDS),
        },
        {
          k: "add-mode",
          under,
          id: ownedId(`m${String(i)}xxxxx`),
          look,
          first: {
            id: ownedId(`f${String(i)}xxxxx`),
            name: `F${String(i)}`,
            kind: pick(ADDED_KINDS),
          },
        },
      ]
      body = step(body, pick(edits))
      expect(noneEmpty(body)).toBe(true)
    }
    const added = rings(body).flatMap((at) =>
      (ringAt(body, at) ?? []).map((n) => n.id)
    )
    expect(added.filter((id) => /^[tmf]\d/.test(id))).not.toEqual([])
    expect(
      added.filter((id) => /^[tmf]\d/.test(id) && !id.includes(OWNERS_MARK))
    ).toEqual([])
  })
})
