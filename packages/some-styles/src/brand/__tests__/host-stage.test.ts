/**
 * The stages a character plays on (#3591, #4177): the water, in the diver's
 * bubble at every shot; the same bytes for the same inputs; breath with each
 * word, more on a louder one; and the whole face under the mask's glass.
 */
import { describe, expect, it } from "vitest"

import type { Area, BeatOf } from "../host"
import { emotionsOf, hostAt, SHOTS } from "../host"
import { stageLayers } from "../host-stage"

const AREA: Area = { x: 0, y: 0, width: 600, height: 600 }

const diver = (more: Partial<BeatOf<"mochi">> = {}): BeatOf<"mochi"> => ({
  atMs: 0,
  character: "mochi",
  role: "diver",
  emotion: "neutral",
  shot: "medium",
  placement: "bottom-left",
  speaking: false,
  ...more,
})

const svgAt = (beat: BeatOf<"mochi">, tMs: number): string =>
  hostAt([beat], 7, tMs, AREA)?.svg ?? ""

const WATER = 'data-part="water"'

/** How many air bubbles are over the character `tMs` in, given its words. */
const breath = (
  words: ReadonlyArray<{ startMs: number; endMs: number; level?: number }>,
  tMs: number
): number =>
  stageLayers("water", 7, tMs, words, "t").over.filter((n) => n.tag === "g")
    .length

describe("the diver's water", () => {
  it("fills the bubble at every shot, a close-up included, and moves", () => {
    for (const shot of SHOTS) {
      const frame = hostAt([diver({ shot })], 7, 1000, AREA)
      expect(frame?.bubble, shot).toBe(1)
      expect(frame?.svg, shot).toContain(WATER)
      expect(svgAt(diver({ shot }), 1500)).not.toBe(frame?.svg)
    }
  })

  it("is the diver's alone, and gone with the bubble", () => {
    expect(svgAt(diver({ role: "presenter" }), 1000)).not.toContain(WATER)
    expect(svgAt(diver({ frame: "none" }), 1000)).not.toContain(WATER)
  })

  it("draws the same bytes for the same beat, seed and t", () => {
    const beat = diver({
      speaking: true,
      words: [{ startMs: 200, endMs: 500, level: 0.8 }],
    })
    for (const t of [0, 400, 1234.5, 9000])
      expect(svgAt({ ...beat }, t)).toBe(svgAt(beat, t))
  })

  it("lets breath out with a word, more on a louder one, and once for a word two steps share", () => {
    const word = (
      level: number
    ): { startMs: number; endMs: number; level: number } => ({
      startMs: 1000,
      endMs: 1300,
      level,
    })
    expect(breath([], 1600)).toBe(0)
    expect(breath([word(0.5)], 900)).toBe(0)
    expect(breath([word(0.1)], 1600)).toBeGreaterThan(0)
    expect(breath([word(1)], 1600)).toBeGreaterThan(breath([word(0.1)], 1600))
    expect(breath([word(1), word(1)], 1600)).toBe(breath([word(1)], 1600))
    expect(breath([word(1)], 6000)).toBe(0)
  })

  it("wears the tanks behind the body and the mask over the face, in every emotion", () => {
    for (const emotion of emotionsOf("mochi")) {
      const svg = svgAt(diver({ emotion }), 1300)
      const at = ["costume-air-tanks", "face", "costume-dive-mask"].map((p) =>
        svg.indexOf(`data-part="${p}"`)
      )
      expect(at[0], emotion).toBeGreaterThan(-1)
      expect(
        [...at].sort((a, b) => a - b),
        emotion
      ).toEqual(at)
    }
  })
})
