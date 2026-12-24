/** @vitest-environment node */
import { layoutCaption, measureFor } from "@burn-ins/lib/captions/layout"
import { captionSpace } from "@burn-ins/lib/captions/space"
import { sizedFor, THEME_IDS, THEMES } from "@burn-ins/lib/captions/theme"
import {
  frameName,
  FRAMES,
  geometryOf,
  inside,
  LANDSCAPE,
  PORTRAIT,
} from "@burn-ins/lib/geometry"
import { breakLines } from "@burn-ins/lib/lines"
import { describe, expect, it } from "vitest"

/** Every look in every frame burn-ins are drawn for. */
const CASES = FRAMES.flatMap((frame) =>
  THEME_IDS.map((id) => ({
    id,
    frame: frameName(frame),
    g: geometryOf(frame),
  }))
)

describe("the caption band (captionSpace)", () => {
  it.each(CASES)(
    "holds every caption the look draws ($id, $frame)",
    ({ id, g }) => {
      const row = [{ text: "MMMM" }]
      const { box } = layoutCaption([row, row], sizedFor(THEMES[id], g), g)
      expect(box.y).toBeGreaterThanOrEqual(
        g.frame.height - captionSpace(g.frame)
      )
    }
  )

  it.each(FRAMES.map((f) => [frameName(f), f] as const))(
    "is no taller than the tallest look's two rows (%s)",
    (_, frame) => {
      const g = geometryOf(frame)
      const row = [{ text: "MMMM" }]
      const highest = Math.min(
        ...THEME_IDS.map(
          (id) => layoutCaption([row, row], sizedFor(THEMES[id], g), g).box.y
        )
      )
      expect(highest - (frame.height - captionSpace(frame))).toBeLessThan(1)
    }
  )
})

describe("the safe area", () => {
  it.each(CASES)(
    "holds two full rows of a look in the lower third ($id, $frame)",
    ({ id, g }) => {
      const theme = sizedFor(THEMES[id], g)
      const row = [{ text: "MMMM" }]
      const { box } = layoutCaption([row, row], theme, g)
      expect(inside(box, g.regions["lower-third"])).toBe(true)
    }
  )

  it.each(
    THEME_IDS.flatMap((id) =>
      (["sideline-talk", "sideline-card", "beside", "cast-cards"] as const).map(
        (layout) => ({ id, layout })
      )
    )
  )(
    "holds two full rows of a look and its speaker's chip in a sideline's captions band ($id, $layout)",
    ({ id, layout }) => {
      const g = geometryOf(LANDSCAPE, layout)
      if (
        g.layout === "cards" ||
        g.layout === "sideline-moment" ||
        g.layout === "ember"
      )
        throw new Error("no captions band")
      const band =
        g.layout === "beside"
          ? g.regions["beside-captions"]
          : g.layout === "cast-cards"
            ? g.regions["cast-captions"]
            : g.regions.captions
      const theme = sizedFor(THEMES[id], g)
      const row = [{ text: "MMMM" }]
      const { box, chip } = layoutCaption([row, row], theme, g, {
        name: "WWWWWWWWWWWWWWWW",
        whose: "owner",
      })
      expect(inside(box, band)).toBe(true)
      if (theme.speaker !== undefined) {
        expect(chip).toBeDefined()
        expect(chip && inside(chip.box, band)).toBe(true)
      }
    }
  )

  it.each(CASES)(
    "shrinks a word too long for a line to fit ($id, $frame)",
    ({ id, g }) => {
      const theme = sizedFor(THEMES[id], g)
      // Three times over in the 16:9 video, whose lines run nearly twice as
      // wide, so it overruns even the smallest look's (sideline's) type.
      const word = "Supercalifragilisticexpialidocious-and-then-some"
      const layout = layoutCaption(
        [[{ text: g.frame === PORTRAIT ? word : word.repeat(3) }]],
        theme,
        g
      )
      expect(layout.fontPx).toBeLessThan(theme.font.sizePx)
      expect(inside(layout.box, g.safeArea)).toBe(true)
    }
  )

  it.each(CASES)(
    "breaks by how wide the letters draw ($id, $frame)",
    ({ id, g }) => {
      // As many narrow words as fit on one line; the same count of wide words,
      // with the same number of characters, does not.
      const measure = measureFor(sizedFor(THEMES[id], g), g)
      const run = (word: string, n: number): Array<{ text: string }> =>
        Array.from({ length: n }, () => ({ text: word }))
      let n = 1
      while (breakLines(run("lit", n + 1), measure).length === 1) n++
      expect(breakLines(run("lit", n), measure)).toHaveLength(1)
      expect(breakLines(run("MWM", n), measure).length).toBeGreaterThan(1)
    }
  )
})
