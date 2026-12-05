/**
 * Mochi behind its cover (#3659), drawn by the rig: every cover drawn, every
 * genre's cover a member of the union, and a covered beat hidden, anxious
 * and ghostly at its start, out on its loud words, the same bytes each
 * time, its cover standing still while it moves.
 */
import { describe, expect, it } from "vitest"

import { textOf } from "../cast"
import { hostAt, type Area, type Beat } from "../host"
import { behindCover, COVER_DRAWINGS } from "../host-cover"
import { coverOf, COVERS } from "../host-role"

const AREA: Area = { x: 96, y: 86, width: 1728, height: 864 }

/** Mochi speaking the owner's take behind the dummy: a quiet start, a loud middle, a quiet end. */
const covered: Beat = {
  atMs: 0,
  character: "mochi",
  emotion: "neutral",
  shot: "close-up",
  placement: "center",
  speaking: true,
  cover: "tackling-dummy",
  words: Array.from({ length: 36 }, (_, i) => ({
    startMs: 500 + i * 360,
    endMs: 800 + i * 360,
    level: i >= 8 && i < 24 ? 0.95 : 0.25,
  })),
}

describe("the covers (#3659)", () => {
  it.each(COVERS)("draws %s with its ids prefixed", (cover) => {
    const text = textOf(COVER_DRAWINGS[cover]((n) => `p-${n}`))
    expect(text.length).toBeGreaterThan(0)
    for (const [, id] of text.matchAll(/id="([^"]+)"/g))
      expect(id?.startsWith("p-")).toBe(true)
  })

  it("gives sports the tackling dummy", () => {
    expect(coverOf("playoff-delta")).toBe("tackling-dummy")
  })

  it("draws the character fainter and in the ghost's filter only while it hides", () => {
    const hidden = textOf(
      behindCover(
        "tackling-dummy",
        [],
        "",
        { pose: "hide", reach: 0, ghost: 1, tremor: 0 },
        "h"
      )
    )
    const out = textOf(
      behindCover(
        "tackling-dummy",
        [],
        "",
        { pose: "out", reach: 1, ghost: 0, tremor: 0 },
        "h"
      )
    )
    expect(hidden).toContain('filter="url(#h-ghost)"')
    expect(out).not.toContain("h-ghost")
  })
})

describe("a covered beat on the rig (#3659)", () => {
  it("is hidden and ghostly at its start, and out on its loud words", () => {
    const start = hostAt([covered], 1, 600, AREA)
    expect(start?.exposure?.pose).toBe("hide")
    expect(start?.exposure?.ghost).toBeGreaterThan(0.9)
    const loud = Array.from({ length: 60 }, (_, k) =>
      hostAt([covered], 1, 3_400 + k * 100, AREA)
    )
    expect(loud.some((f) => f?.exposure?.pose === "out")).toBe(true)
    expect(start?.svg).toContain('data-part="cover-tackling-dummy"')
  })

  it.each([
    ["behind", { ...covered, cover: undefined }, covered],
    ["out from", covered, { ...covered, cover: undefined }],
  ] as const)("cuts stepping %s a cover, never gliding", (_, from, to) => {
    const beats: ReadonlyArray<Beat> = [
      { ...from, atMs: 0, shot: "long", placement: "bottom-left" },
      { ...to, atMs: 1_000 },
    ]
    const arrived = hostAt(beats, 1, 1_001, AREA)
    const settled = hostAt(beats, 1, 3_000, AREA)
    expect(arrived?.box).toEqual(settled?.box)
  })

  it("draws the same bytes from the same beats, seed and t", () => {
    for (const t of [600, 2_000, 5_000, 9_000, 14_000])
      expect(hostAt([covered], 7, t, AREA)?.svg).toBe(
        hostAt([covered], 7, t, AREA)?.svg
      )
  })

  it("keeps its cover still while the character moves", () => {
    const dummyOf = (t: number): string => {
      const svg = hostAt([covered], 3, t, AREA)?.svg ?? ""
      return svg.slice(svg.indexOf('id="host-mochi-tackling-dummy-vinyl"'))
    }
    expect(dummyOf(1_000)).toBe(dummyOf(6_000))
  })

  it("leaves a beat with no cover as it was", () => {
    const { cover: _cover, ...bare } = covered
    const f = hostAt([bare], 1, 2_000, AREA)
    expect(f?.exposure).toBeNull()
    expect(f?.svg).not.toContain("cover-")
  })
})
