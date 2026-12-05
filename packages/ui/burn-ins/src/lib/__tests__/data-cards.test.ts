/** @vitest-environment node */
import { BAR_BACK, BAR_COLOURS } from "@burn-ins/lib/bars"
import { frameAt, prepare } from "@burn-ins/lib/burn-in"
import { cardBody } from "@burn-ins/lib/cards"
import {
  geometryOf,
  inside,
  LANDSCAPE,
  overlaps,
  PORTRAIT,
  type FrameSize,
} from "@burn-ins/lib/geometry"
import { INK } from "@burn-ins/lib/journal"
import { SAMPLES } from "@burn-ins/lib/samples"
import { describe, expect, it } from "vitest"

const STAMP = { sources: ["paulgsc/some-ui@7a3dc3f"], date: "2026-11-21" }

const card = (
  kind: "stat-pair" | "scatter",
  params: object,
  frame: FrameSize = LANDSCAPE
): ReturnType<typeof prepare> =>
  prepare(
    {
      kind,
      design: kind === "stat-pair" ? "pair-v1" : "scatter-v1",
      params: { title: "T", stamp: STAMP, ...params },
    },
    frame
  )

const refused = (kind: "stat-pair" | "scatter", params: object): string => {
  const p = card(kind, params)
  return p.ok ? "" : p.problems.join("\n")
}

const PAIR = {
  stats: [
    { value: "13", label: "OWLS", highlight: true },
    { value: "17", label: "LEAGUE" },
  ],
  line: "Their big games come on fewer touches.",
}

describe("the stat pair card", () => {
  it("brings in each number, then the line", () => {
    const p = card("stat-pair", PAIR)
    if (!p.ok) throw new Error(p.problems.join("; "))
    const shown = [0, 1_500, 2_700, 60_000].map((t) => {
      const f = frameAt(p.value, t)
      return f.kind === "stat-pair" ? f.frame.items.length : -1
    })
    expect(shown).toEqual([0, 1, 2, 3])
  })

  it("sets the highlighted number in full ink and the other muted", () => {
    const p = card("stat-pair", PAIR)
    if (!p.ok) throw new Error(p.problems.join("; "))
    const f = frameAt(p.value, 60_000)
    if (f.kind !== "stat-pair") throw new Error(f.kind)
    expect(f.frame.items.map((i) => i.blocks[0]?.style.colour)).toEqual([
      INK.text,
      INK.muted,
      INK.text,
    ])
  })

  it("refuses a value said across a number and its label, and blank words", () => {
    expect(
      refused("stat-pair", {
        stats: [
          { value: "PORT=", label: "8080" },
          { value: "17", label: "LEAGUE" },
        ],
      })
    ).toContain("gives PORT a value")
    expect(
      refused("stat-pair", {
        stats: [
          { value: "17", label: "RATE=5" },
          { value: "17", label: "LEAGUE" },
        ],
      })
    ).toContain("gives RATE a value")
    expect(
      refused("stat-pair", {
        stats: [
          { value: " ", label: "OWLS" },
          { value: "17", label: "LEAGUE" },
        ],
      })
    ).not.toBe("")
  })

  it("refuses a number, a label or a line that doesn't fit, and two highlights", () => {
    expect(
      refused("stat-pair", {
        stats: [
          { value: "1,234,567,890,123,456", label: "OWLS" },
          { value: "17", label: "LEAGUE" },
        ],
      })
    ).toContain("number 1: it doesn't fit")
    expect(
      refused("stat-pair", { ...PAIR, line: "word ".repeat(60).trim() })
    ).toContain("the line doesn't fit")
    expect(
      refused("stat-pair", {
        stats: PAIR.stats.map((s) => ({ ...s, highlight: true })),
      })
    ).toContain("both numbers are highlighted; one is")
  })
})

describe("the scatter card", () => {
  const sample: unknown = SAMPLES.scatter
  const SCATTER: object =
    typeof sample === "object" && sample !== null ? sample : {}

  it("colours the highlighted point, a named point and the rest apart", () => {
    const p = card("scatter", SCATTER)
    if (!p.ok) throw new Error(p.problems.join("; "))
    const f = frameAt(p.value, 60_000)
    if (f.kind !== "scatter") throw new Error(f.kind)
    const fills = f.frame.dots.panels.map((d) => d.fill)
    // The highlighted point is drawn last, over the rest.
    expect(fills.at(-1)).toBe(BAR_COLOURS[0])
    expect(new Set(fills.slice(0, -1))).toEqual(new Set([INK.text, BAR_BACK]))
    expect(f.frame.names.blocks).toHaveLength(3)
  })

  it("brings in the points, then their names", () => {
    const p = card("scatter", SCATTER)
    if (!p.ok) throw new Error(p.problems.join("; "))
    const at = (t: number): readonly [number, number] => {
      const f = frameAt(p.value, t)
      return f.kind === "scatter"
        ? [f.frame.dots.panels.length, f.frame.names.blocks.length]
        : [-1, -1]
    }
    expect([at(0), at(1_500), at(60_000)]).toEqual([
      [0, 0],
      [6, 0],
      [6, 3],
    ])
  })

  it("keeps a dot at its axes' bounds, and every name, inside the body, clear of each other", () => {
    const corners = {
      x: { name: "OFF SCRIPT MORE →", from: 0, to: 1 },
      y: { name: "MORE FROM THE PLAY AS DRAWN →", from: 0, to: 1 },
      points: [
        { x: 1, y: 1, highlight: true },
        { x: 0, y: 0 },
        { x: 0, y: 1, label: "Owls" },
        { x: 1, y: 0 },
        { x: 0.5, y: 0.5, label: "Foxes" },
        { x: 0.3, y: 0, label: "Herons" },
      ],
    }
    for (const frame of [LANDSCAPE, PORTRAIT]) {
      const p = card("scatter", corners, frame)
      if (!p.ok) throw new Error(p.problems.join("; "))
      const f = frameAt(p.value, 60_000)
      if (f.kind !== "scatter") throw new Error(f.kind)
      const body = cardBody(geometryOf(frame))
      const boxes = [
        ...f.frame.axes.blocks.map((b) => b.box),
        ...f.frame.dots.panels.map((d) => d.box),
        ...f.frame.names.blocks.map((b) => b.box),
      ]
      for (const b of boxes)
        expect(inside(b, body), JSON.stringify(b)).toBe(true)
      const words = [
        ...f.frame.axes.blocks.map((b) => b.box),
        ...f.frame.names.blocks.map((b) => b.box),
      ]
      const dots = [
        ...f.frame.dots.panels.map((d) => d.box),
        ...f.frame.axes.panels.map((a) => a.box),
      ]
      const clashes = words.flatMap((w) =>
        [...dots, ...words]
          .filter((o) => o !== w && overlaps(w, o))
          .map((o) => JSON.stringify([w, o]))
      )
      expect(clashes).toEqual([])
    }
  })

  it("refuses a name with no room beside its dot clear of another", () => {
    expect(
      refused("scatter", {
        x: { name: "X →", from: 0, to: 1 },
        y: { name: "Y →", from: 0, to: 1 },
        points: [
          { x: 0.49, y: 0.5 },
          { x: 0.5, y: 0.5, label: "Alpha" },
          { x: 0.51, y: 0.5 },
          { x: 0.49, y: 0.56 },
          { x: 0.51, y: 0.56 },
        ],
      })
    ).toContain("its label doesn't fit beside it")
  })

  it("refuses a point outside its axes, a label that doesn't fit, and two highlights", () => {
    const axes = {
      x: { name: "X →", from: 0, to: 1 },
      y: { name: "Y →", from: 0, to: 1 },
    }
    expect(
      refused("scatter", { ...axes, points: [{ x: 2, y: 0.5 }] })
    ).toContain("point 1: it lies outside the axes")
    expect(
      refused("scatter", {
        ...axes,
        x: { name: "X", from: -1e308, to: 1e308 },
        points: [{ x: 1e308, y: 0.5 }],
      })
    ).toContain("an axis spans too far to draw")
    expect(
      refused("scatter", {
        ...axes,
        points: [{ x: 0.5, y: 0.5, label: "name ".repeat(40).trim() }],
      })
    ).toContain("point 1: its label doesn't fit")
    expect(
      refused("scatter", {
        ...axes,
        points: [
          { x: 0.2, y: 0.2, highlight: true },
          { x: 0.4, y: 0.4, highlight: true },
        ],
      })
    ).toContain("more than one point is highlighted; one is")
  })
})
