/**
 * The disclosure (PDIP2, #3668), design `lower-third-v1`: who made what in a
 * conversation essay, said in the sideline's lower third while a scene says
 * it aloud. One or two lines, each in the tone of whose part it names: the
 * owner's (their intuition, in their own voice) or the agent's (the analysis,
 * and the voice it wrote). It holds the `disclosure` region, above the
 * captions, so the two are on screen together without covering each other.
 *
 * Its lines share one size, the largest from a closed list at which every
 * line fits on one row (`fitLine`'s steps), and it is refused, by name,
 * when one doesn't fit at the smallest.
 */

import { z } from "zod"

import type { Box, Geometry } from "./geometry"
import type { Panel, TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, setText, widthOf, type TextBlock } from "./text"

export const DISCLOSURE_DESIGNS = ["lower-third-v1"] as const

/** Whose part a line names, and the colour it is said in. */
const TONES = ["owner", "agent"] as const
type DisclosureTone = (typeof TONES)[number]
const DISCLOSURE_TONES: Readonly<Record<DisclosureTone, string>> = {
  owner: "#d9b25a",
  agent: "#9fb7c8",
}

export const DisclosureParamsSchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        text: z.string().trim().min(1).max(80),
        tone: z.enum(TONES),
      })
    )
    .min(1)
    .max(2),
})

export type DisclosureParams = z.infer<typeof DisclosureParamsSchema>

/** In the frame's pixels; the 16:9 video's shorter side is 1080 (`./geometry`). */
const SIZE_PX = 30
const FLOOR_PX = 24
const LINE_HEIGHT = 1.25
const PAD = { x: 24, y: 14 } as const
const RADIUS = 24
const GROUND = "#07120cd9"

export type DisclosureFrame = TextFrame

/** Every line on one row at `sizePx`, from the top left of `inner`, or null. */
function linesAt(
  p: DisclosureParams,
  sizePx: number,
  inner: Box
): ReadonlyArray<TextBlock> | null {
  const blocks: Array<TextBlock> = []
  for (const [i, line] of p.lines.entries()) {
    const style = barlow(800, sizePx, DISCLOSURE_TONES[line.tone], LINE_HEIGHT)
    const block = setText(
      line.text,
      style,
      { x: inner.x, y: inner.y + i * sizePx * LINE_HEIGHT, width: inner.width },
      1
    )
    if (block === null) return null
    blocks.push(block)
  }
  return blocks
}

export function drawDisclosure(
  p: DisclosureParams,
  g: Geometry<"sideline-talk"> | Geometry<"sideline-card">
): Parsed<DisclosureFrame> {
  const band = g.regions.disclosure
  const inner = {
    x: band.x + PAD.x,
    y: band.y,
    // One pixel short, for the pixel the plate adds past its longest line.
    width: band.width - 2 * PAD.x - 1,
    height: band.height,
  }
  for (let size = SIZE_PX; size >= FLOOR_PX; size -= 2) {
    const set = linesAt(p, size, inner)
    if (set === null) continue
    const textHeight = set.length * size * LINE_HEIGHT
    const height = textHeight + 2 * PAD.y
    if (height > band.height) continue
    const top = band.y + (band.height - height) / 2
    // As wide as its longest line, one pixel over the measure so no row wraps.
    const textWidth =
      Math.ceil(
        Math.max(...set.map((b) => widthOf(b.rows[0] ?? "", b.style)))
      ) + 1
    const panel: Panel = {
      box: { x: band.x, y: top, width: textWidth + 2 * PAD.x, height },
      fill: GROUND,
      edge: "transparent",
      edgePx: 0,
      radiusPx: RADIUS,
    }
    return {
      ok: true,
      value: {
        panels: [panel],
        blocks: set.map((b) => ({
          ...b,
          box: {
            ...b.box,
            y: b.box.y - band.y + top + PAD.y,
            width: textWidth,
          },
        })),
      },
    }
  }
  return { ok: false, problems: ["the disclosure doesn't fit"] }
}
