/**
 * Clock's dial is drawn in its theme's night (`nightOf`, #3845), so each of
 * its mode hues (C2138) is a mark on every night's ground: whatever theme the
 * person picked, the dial's fine detail stays legible.
 */
import { describe, expect, it } from "vitest"

import { CONTRAST_FLOOR } from "../feeling"
import { getSessionTheme, nightOf, SESSION_THEMES } from "../registry"
import { sessionColours } from "../sources"
import { channels, contrast } from "../video-palette"

const HUES = ["red", "orange", "yellow", "green", "teal", "blue", "violet"]

/** The dial draws a kept window's arc at this opacity (`dial-face.tsx`). */
const KEPT_OPACITY = 0.75

/** `mark` at `alpha` over `ground`, as the page blends it. */
function over(mark: string, ground: string, alpha: number): string {
  const m = channels(mark)
  const g = channels(ground)
  return `#${m
    .map((c, i) =>
      Math.round(alpha * c + (1 - alpha) * (g[i] ?? 0))
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`
}

describe.each(SESSION_THEMES.map((t) => [t.id, t] as const))(
  "the dial in %s",
  (_, theme) => {
    const night = nightOf(theme)

    it("is drawn in a dark theme", () => {
      expect(getSessionTheme(night)?.mode).toBe("dark")
    })

    it.each(HUES)("%s is a mark on its ground", (hue) => {
      const colours = sessionColours(night, ["--background", `--mode-${hue}`])
      const ground = colours["--background"]
      const mark = colours[`--mode-${hue}`]
      expect(ground).toBeDefined()
      expect(mark, hue).toBeDefined()
      expect(contrast(mark!, ground!)).toBeGreaterThanOrEqual(
        CONTRAST_FLOOR.mark
      )
      expect(
        contrast(over(mark!, ground!, KEPT_OPACITY), ground!),
        `${hue} as a kept arc`
      ).toBeGreaterThanOrEqual(CONTRAST_FLOOR.mark)
    })
  }
)

it("draws a theme the registry doesn't hold in the plain night", () => {
  const sepia = { ...SESSION_THEMES[0], id: "sepia" }
  expect(nightOf(sepia)).toBe("dark")
})
