/**
 * Clock's mode hues (#3845, C2138): seven, in the light and the dark base
 * palettes, each a mark the dial draws on the page's background, so each
 * holds the 3:1 a non-text mark needs (WCAG 1.4.11) against it. Named themes
 * set no hues of their own yet and inherit these.
 */
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import type { Oklch } from "../feeling"
import { CONTRAST_FLOOR, contrastRatio } from "../feeling"

const BASE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../tokens/base.css"),
  "utf8"
)

const HUES = ["red", "orange", "yellow", "green", "teal", "blue", "violet"]

/** The block opened by `header`, as its `--name: oklch(...)` values. */
function block(header: string): ReadonlyMap<string, Oklch> {
  const start = BASE.indexOf(`${header} {`)
  expect(start, header).toBeGreaterThanOrEqual(0)
  const body = BASE.slice(start, BASE.indexOf("\n}", start))
  const out = new Map<string, Oklch>()
  for (const m of body.matchAll(
    /(--[a-z-]+):\s*oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)deg\)/g
  ))
    out.set(m[1]!, [Number(m[2]) / 100, Number(m[3]), Number(m[4])])
  return out
}

describe.each([
  ["light", ":root,\n.session-theme"],
  ["dark", ".dark"],
])("the %s palette's mode hues", (_, header) => {
  it.each(HUES)("%s is a mark on its background", (hue) => {
    const palette = block(header)
    const ground = palette.get("--background")
    const color = palette.get(`--mode-${hue}`)
    expect(ground).toBeDefined()
    expect(color, hue).toBeDefined()
    expect(contrastRatio(color!, ground!)).toBeGreaterThanOrEqual(
      CONTRAST_FLOOR.mark
    )
  })
})
