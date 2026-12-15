import { describe, expect, it } from "vitest"

import { keptSince } from "@/lib/clock/dial-kept"
import { fold } from "@/lib/clock/fold"
import type { TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { RING_MAX } from "@/lib/clock/mode-basket"
import { OWNERS_MARK } from "@/lib/clock/mode-schema"
import { SEED, SEED_KINDS } from "@/lib/clock/mode-seed"
import type { Mode } from "@/lib/clock/modes"
import { around, parentOf, placeOf, SEED_TREE, treeOf } from "@/lib/clock/modes"
import type { ClockRecord, ModeBody } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"

import { at, said, world } from "./world"

const { hueOf, isRoutine, isTask, ringOf, routineOf, taskOfPath } = SEED_TREE

const AT = "2026-12-07T09:00:00.000Z"

/** Every ring of the tree: the places, then each node's. */
function rings(): ReadonlyArray<ReadonlyArray<Mode>> {
  const out: Array<ReadonlyArray<Mode>> = [ringOf(null)]
  const walk = (ring: ReadonlyArray<Mode>): void => {
    for (const m of ring) {
      const under = ringOf(m)
      if (under.length > 0) {
        out.push(under)
        walk(under)
      }
    }
  }
  walk(ringOf(null))
  return out
}

describe("MD1: the mode tree", () => {
  it("holds rings of at most twelve, neighbours differing in hue, wrapping", () => {
    for (const ring of rings()) {
      expect(ring.length).toBeLessThanOrEqual(RING_MAX)
      ring.forEach((m, i) => {
        const after = ring[(i + 1) % ring.length]
        if (after !== m)
          expect(hueOf(after), `${m} → ${after}`).not.toBe(hueOf(m))
      })
    }
  })

  it("turns clockwise to the usual next, the last back to the first, either way", () => {
    const home = ringOf("home")
    expect(around(home, "home/wind-down", 1)).toBe("home/sleep")
    expect(around(home, "home/sleep", 1)).toBe("home/wake")
    expect(around(home, "home/wake", -1)).toBe("home/sleep")
    expect(around(home, "home/wake", -2)).toBe("home/wind-down")
  })

  it("knows each task's place and parent, and the places by name", () => {
    expect(placeOf("home/study/topik")).toBe("home")
    expect(parentOf("home/study/topik")).toBe("home/study")
    expect(parentOf("car")).toBeNull()
    expect(isTask("car")).toBe(true)
    expect(isTask("home/study")).toBe(false)
    expect(isTask("home/nap")).toBe(false)
  })

  it("holds no seed id with the owner's mark, so no mode of theirs shares a path with the seed's (#3965)", () => {
    const ids: Array<string> = []
    const walk = (ring: ReadonlyArray<TreeNode>): void => {
      for (const n of ring) {
        ids.push(n.id)
        walk(n.cycle ?? [])
      }
    }
    walk(SEED.places)
    expect(ids.filter((id) => id.includes(OWNERS_MARK))).toEqual([])
  })

  it("names every node, and reads every task as its kind", () => {
    // Held at compile time too: a seed task with no kind fails to compile.
    expect(SEED_KINDS).toBe(true)
    expect(SEED_TREE.nameOf("home/projects")).toBe("My projects")
    expect(SEED_TREE.nameOf("car")).toBe("Driving")
    expect(SEED_TREE.kindOf("home/projects")).toBe("work")
    expect(SEED_TREE.kindOf("home/study/topik")).toBe("practice")
    for (const task of SEED_TREE.tasks)
      expect(() => SEED_TREE.kindOf(task)).not.toThrow()
  })

  it("keeps a hidden node off the dial and still reads it (#3965)", () => {
    const [home, ...rest] = SEED.places
    const hidden: TreeBody = {
      ...SEED,
      places: [
        {
          ...home,
          cycle: home.cycle?.map((n) =>
            n.id === "clean" ? { ...n, hidden: true as const } : n
          ),
        },
        ...rest,
      ],
    }
    const tree = treeOf(hidden)
    expect(tree.ringOf("home")).not.toContain("home/clean")
    expect(tree.tasks).not.toContain("home/clean")
    expect(tree.isTask("home/clean")).toBe(true)
    expect(tree.nameOf("home/clean")).toBe("Cleaning")
    expect(tree.taskOfPath("home/clean")).toBe("home/clean")
  })
})

const mode = (body: Record<string, unknown>): unknown => ({
  id: "m",
  kind: "mode",
  day: 0,
  recordedAt: AT,
  body: { from: 600, via: "dial", recordedAt: 600, seq: 0, ...body },
})

describe("MD2: a mode record reads back by its shape, never by today's tree", () => {
  it.each([
    ["open", { path: "car" }],
    ["closed", { path: "car", until: 660 }],
    ["a task the tree no longer has", { path: "home/nap" }],
    ["home sensed", { path: "home", via: "link", until: 660 }],
  ])("keeps %s", (_, body) => {
    expect(isClockRecord(mode(body))).toBe(true)
  })

  it.each([
    ["an end before its start", { path: "car", until: 600 }],
    ["an empty path", { path: "" }],
    ["a path longer than home keeps", { path: "x".repeat(65) }],
    ["another way of saying", { path: "car", via: "tap" }],
    ["home sensed without an end", { path: "home", via: "link" }],
    ["home sensed somewhere else", { path: "car", via: "link", until: 660 }],
  ])("refuses %s", (_, body) => {
    expect(isClockRecord(mode(body))).toBe(false)
  })
})

const rec = (id: string, body: ModeBody, recordedAt = AT): ClockRecord => ({
  id,
  kind: "mode",
  day: 0,
  recordedAt,
  body,
})

describe("MD3: the fold reads a task dialled as a check-in", () => {
  it("as the task's kind and practice, open or closed", () => {
    const { happened } = fold([
      rec("a", {
        path: "home/study/topik",
        from: 600,
        via: "dial",
        recordedAt: 600,
        seq: 0,
      }),
      rec("b", {
        path: "home/sleep",
        from: 0,
        until: 420,
        via: "dial",
        recordedAt: 600,
        seq: 1,
      }),
      rec("c", {
        path: "home/nap",
        from: 700,
        via: "dial",
        recordedAt: 700,
        seq: 2,
      }),
    ])
    expect(happened.checkIns).toEqual([
      {
        from: 600,
        kind: "practice",
        practice: "topik",
        via: "dial",
        recordedAt: 600,
        seq: 0,
        mode: "home/study/topik",
      },
      {
        from: 0,
        until: 420,
        kind: "sleep",
        via: "dial",
        recordedAt: 600,
        seq: 1,
        // A record kept before sleep grew its steps reads as the step it meant (C2184).
        mode: "home/sleep/asleep",
      },
      { from: 700, kind: "other", via: "dial", recordedAt: 700, seq: 2 },
    ])
  })

  it("home sensed: the newest record of a stretch's start holds its end, and is never a check-in", () => {
    const link = (id: string, until: number, recordedAt: string): ClockRecord =>
      rec(
        id,
        {
          path: "home",
          from: 600,
          until,
          via: "link",
          recordedAt: until,
          seq: 0,
        },
        recordedAt
      )
    const { happened } = fold([
      link("x", 700, "2026-12-07T09:00:00.000Z"),
      link("y", 760, "2026-12-07T10:00:00.000Z"),
    ])
    expect(happened.sensed.home).toEqual([{ from: 600, until: 760 }])
    expect(happened.checkIns).toEqual([])
  })
})

describe("MD5: what is kept, as stretches (C2137)", () => {
  it("reads what was kept since yesterday as stretches", () => {
    const c = said({ from: at(1, 18), until: at(1, 19), kind: "rest" })
    const w = world(at(1, 20), { checkIns: [c] })
    const out = keptSince(w, at(1, 0))
    expect(out.map(({ from, until }) => ({ from, until }))).toEqual([
      { from: at(1, 18), until: at(1, 19) },
    ])
  })
})

describe("MD7: routines are steps in order, and paths the tree grew under still read (C2184)", () => {
  it("holds getting up and getting ready for bed as routines of their steps", () => {
    expect(isRoutine("home/wake")).toBe(true)
    expect(ringOf("home/wake")).toEqual([
      "home/wake/in-bed",
      "home/wake/wash",
      "home/wake/dress",
    ])
    expect(routineOf("home/sleep/prepare/teeth")).toBe("home/sleep/prepare")
    expect(routineOf("home/sleep/asleep")).toBeNull()
    expect(isRoutine("home/sleep")).toBe(false)
  })

  it("reads a record kept as getting up or sleep as the step it meant, and nothing else", () => {
    expect(taskOfPath("home/wake")).toBe("home/wake/in-bed")
    expect(taskOfPath("home/sleep")).toBe("home/sleep/asleep")
    expect(taskOfPath("home/study/topik")).toBe("home/study/topik")
    expect(taskOfPath("home/study")).toBeNull()
    expect(taskOfPath("home/nap")).toBeNull()
    // An object's own names are no path (WAS once read them as tasks).
    expect(taskOfPath("constructor")).toBeNull()
    expect(taskOfPath("__proto__")).toBeNull()
  })
})
