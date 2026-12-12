/**
 * Clock's dial is drawn in its theme's night (`nightOf`, #3845), so each of
 * its mode hues (C2138) is a mark on every night's ground: whatever theme the
 * person picked, the dial's fine detail stays legible.
 */
import { describe, expect, it } from "vitest"

import { CONTRAST_FLOOR } from "../feeling"
import { getSessionTheme, nightOf, SESSION_THEME_IDS } from "../registry"
import { sessionColours } from "../sources"
import { contrast } from "../video-palette"

const HUES = ["red", "orange", "yellow", "green", "teal", "blue", "violet"]

describe.each(SESSION_THEME_IDS)("the dial in %s", (id) => {
  const night = nightOf(id)

  it("is drawn in a dark theme", () => {
    expect(getSessionTheme(night)?.mode).toBe("dark")
  })

  it.each(HUES)("%s is a mark on its ground", (hue) => {
    const colours = sessionColours(night, ["--background", `--mode-${hue}`])
    const ground = colours["--background"]
    const mark = colours[`--mode-${hue}`]
    expect(ground).toBeDefined()
    expect(mark, hue).toBeDefined()
    expect(contrast(mark!, ground!)).toBeGreaterThanOrEqual(CONTRAST_FLOOR.mark)
  })
})

it("draws a theme the registry doesn't hold in the plain night", () => {
  expect(nightOf("sepia")).toBe("dark")
})
