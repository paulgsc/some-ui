/** @vitest-environment node */
import { frameAt, popLook } from "@burn-ins/lib/captions/frame"
import {
  sizedFor,
  THEMES,
  type CaptionTheme,
} from "@burn-ins/lib/captions/theme"
import { captionsFor, groupCaptions } from "@burn-ins/lib/captions/timing"
import { geometryOf, inside, LANDSCAPE, PORTRAIT } from "@burn-ins/lib/geometry"
import { WHOSE_TONES } from "@burn-ins/lib/whose"
import { describe, expect, it } from "vitest"

import { byChars, word } from "./word"

// Two captions: "third and" (said 0 to 400, up until 900) and "eleven"
// (said 1000 to 1300, up until 1800).
const CAPTIONS = groupCaptions(
  [
    { words: [word("third", 0, 200), word("and", 250, 400)] },
    { words: [word("eleven", 1000, 1300)] },
  ],
  byChars(40)
)
const SHORT = geometryOf(PORTRAIT)
const popping: CaptionTheme = THEMES.gridiron
const still: CaptionTheme = THEMES.broadcast

const states = (t: number, theme = popping): Array<string> | null => {
  const f = frameAt(CAPTIONS, theme, SHORT, t)
  return f.caption === null ? null : f.rows.flat().map((w) => w.state)
}

describe("the frame at a time", () => {
  it("shows nothing before the first word and after the last caption", () => {
    expect(frameAt(CAPTIONS, popping, SHORT, -1).caption).toBeNull()
    expect(frameAt(CAPTIONS, popping, SHORT, 1800).caption).toBeNull()
    expect(frameAt([], popping, SHORT, 0).caption).toBeNull()
  })

  it("changes caption exactly at the boundary", () => {
    expect(frameAt(CAPTIONS, popping, SHORT, 899).caption).toBe(0)
    expect(frameAt(CAPTIONS, popping, SHORT, 900).caption).toBeNull()
    expect(frameAt(CAPTIONS, popping, SHORT, 1000).caption).toBe(1)
    expect(frameAt(CAPTIONS, popping, SHORT, 1799).caption).toBe(1)
  })

  it("moves the highlight word by word, and holds it in the gap between words", () => {
    expect(states(0)).toEqual(["now", "ahead"])
    expect(states(220)).toEqual(["now", "ahead"])
    expect(states(250)).toEqual(["said", "now"])
    expect(states(850)).toEqual(["said", "now"])
  })

  it("pops each word in from when it is said, over the theme's duration", () => {
    const pops = (t: number): Array<number> => {
      const f = frameAt(CAPTIONS, popping, SHORT, t)
      return f.caption === null ? [] : f.rows.flat().map((w) => w.pop)
    }
    expect(pops(0)).toEqual([0, 0])
    expect(pops(70)).toEqual([0.5, 0])
    expect(pops(250 + 140)).toEqual([1, 1])
  })

  it("shows the whole caption at once when the theme has no pop-in", () => {
    const f = frameAt(CAPTIONS, still, SHORT, 0)
    expect(f.caption === null ? [] : f.rows.flat().map((w) => w.pop)).toEqual([
      1, 1,
    ])
  })
})

describe("a word's pop", () => {
  it("starts hidden and small, overshoots, and settles at full size", () => {
    expect(popLook(0).scale).toBeCloseTo(0.6)
    expect(popLook(0).opacity).toBe(0)
    expect(popLook(0.7).scale).toBeGreaterThan(1)
    expect(popLook(1)).toEqual({ scale: 1, opacity: 1 })
  })
})

describe("a conversation's captions on the sideline (PDIP2)", () => {
  const TALK = geometryOf(LANDSCAPE, "sideline-talk")
  if (TALK.layout !== "sideline-talk") throw new Error("not the talk layout")
  const theme = sizedFor(THEMES.sideline, TALK)
  const lines = [
    {
      speaker: { name: "Mochi", whose: "owner" as const },
      words: [
        word("my", 0, 100),
        {
          ...word("gut", 150, 300),
          notes: [
            { emotion: "curious" as const, weight: 0.2 },
            { emotion: "intuition" as const, weight: 0.9 },
          ],
        },
        word("says", 350, 500),
      ],
    },
  ]
  const at = (t: number, look = theme): ReturnType<typeof frameAt> =>
    frameAt(captionsFor(lines, look, TALK), look, TALK, t)

  it("names who says it on a chip in their colour, over the caption, inside the captions band", () => {
    const f = at(200)
    if (f.caption === null) throw new Error("no caption")
    const chip = f.layout.chip
    expect(chip?.name.rows).toEqual(["Mochi"])
    expect(chip?.ground).toBe(WHOSE_TONES.owner)
    expect(chip && chip.box.y + chip.box.height).toBeLessThanOrEqual(
      f.layout.box.y
    )
    for (const box of [f.layout.box, chip?.box])
      expect(box && inside(box, TALK.regions.captions)).toBe(true)
  })

  it("tints a word by the feeling it carries most, and leaves the rest as they are", () => {
    const f = at(200)
    if (f.caption === null) throw new Error("no caption")
    expect(f.rows.flat().map((w) => w.tint ?? null)).toEqual([
      null,
      theme.tints?.intuition,
      null,
    ])
  })

  it("draws no chip and no tint in a look without them", () => {
    const plain = sizedFor(THEMES.broadcast, TALK)
    const f = at(200, plain)
    if (f.caption === null) throw new Error("no caption")
    expect(f.layout.chip).toBeUndefined()
    expect(f.rows.flat().some((w) => w.tint !== undefined)).toBe(false)
  })
})
