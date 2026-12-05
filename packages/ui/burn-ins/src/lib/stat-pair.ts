/**
 * The stat pair card (PDIP3, #3665), design `pair-v1`: a card's kicker and
 * title in the header, and in the body two numbers side by side, each big
 * over its label ("13" over "NINERS", "17" over "LEAGUE"), then an optional
 * line under both. The numbers come in one at a time, then the line.
 *
 * One number may be `highlight`ed, the one the card is about: it is set in
 * the text's ink and the other in the muted ink. Every word is in the
 * cards' ink. Its values come from the cut list, as it shows them ("13",
 * "1 in 40"), which names their source in its stamp.
 *
 * It never cuts text: `prepare` refuses, naming it, a number, label or line
 * that doesn't fit its column.
 */

import { z } from "zod"

import {
  appearing,
  cardBody,
  cardHeading,
  CardHeadSchema,
  drawStamp,
  ItemAtSchema,
  itemTimes,
  movedBlock,
  plainWordsProblem,
  type StampLine,
} from "./cards"
import type { Box, Geometry } from "./geometry"
import { INK, textBoxes, type TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, setText, widthOf, type TextBlock } from "./text"

export const STAT_PAIR_DESIGNS = ["pair-v1"] as const

const StatSchema = z.strictObject({
  /** The number as shown: "13", "1 in 40", "+0.31". */
  value: z.string().trim().min(1),
  label: z.string().trim().min(1),
  highlight: z.boolean().default(false),
  atMs: ItemAtSchema,
})

export const StatPairParamsSchema = z
  .strictObject({
    ...CardHeadSchema.shape,
    stats: z.tuple([StatSchema, StatSchema]),
    /** A line under both: what the pair says. */
    line: z.string().trim().default(""),
    lineAtMs: ItemAtSchema,
  })
  .refine((p) => p.stats.filter((s) => s.highlight).length <= 1, {
    message: "both numbers are highlighted; one is",
    path: ["stats"],
  })

export type StatPairParams = z.infer<typeof StatPairParamsSchema>

/** In the frame's pixels; both frames' shorter side is 1080 (`./geometry`). */
const VALUE = barlow(800, 160, INK.text, 1)
const VALUE_BACK = barlow(800, 160, INK.muted, 1)
const LABEL = barlow(800, 34, INK.muted, 1.2)
const LINE = barlow(600, 34, INK.text, 1.3)
const GUTTER = 48
const LABEL_GAP = 12

type Item = {
  readonly blocks: ReadonlyArray<TextBlock>
  readonly atMs: number
}

/** The pair drawn once, for `statPairAt` to time. */
export type StatPairDrawing = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  /** The two numbers, then the line, if any. */
  readonly items: ReadonlyArray<Item>
}

export type StatPairFrame = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly items: ReadonlyArray<{
    readonly item: number
    readonly opacity: number
    readonly blocks: ReadonlyArray<TextBlock>
  }>
}

/** `text` on one row, centred in `column` at `y`; null when it doesn't fit. */
function centred(
  text: string,
  style: Parameters<typeof setText>[1],
  column: Box,
  y: number
): TextBlock | null {
  const width = Math.ceil(widthOf(text, style)) + 1
  if (width > column.width) return null
  return setText(
    text,
    style,
    { x: column.x + (column.width - width) / 2, y, width },
    1
  )
}

export function drawStatPair(
  p: StatPairParams,
  g: Geometry
): Parsed<StatPairDrawing> {
  const heading = cardHeading(p, g)
  if (!heading.ok) return heading
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  // Each number and label alone, and joined as the eye reads them, so
  // `PORT=` over `8080` gives a value as `PORT=8080` would.
  const words = [
    ...p.stats.map(
      (s, i) =>
        plainWordsProblem(`number ${i + 1}`, `${s.value}\n${s.label}`) ??
        plainWordsProblem(`number ${i + 1}`, `${s.value}${s.label}`)
    ),
    plainWordsProblem("the line", p.line),
  ].filter((w): w is string => w !== null)
  if (words.length > 0) return { ok: false, problems: words }

  const box = cardBody(g)
  const lineHeight = p.line === "" ? 0 : LINE.sizePx * LINE.lineHeight + GUTTER
  const pairHeight =
    VALUE.sizePx * VALUE.lineHeight +
    LABEL_GAP +
    LABEL.sizePx * LABEL.lineHeight
  const top = box.y + (box.height - pairHeight - lineHeight) / 2
  const columnWidth = (box.width - GUTTER) / 2
  const lit = p.stats.some((s) => s.highlight)
  const problems: Array<string> = []
  const times = itemTimes([...p.stats.map((s) => s.atMs), p.lineAtMs])
  const items: Array<Item> = []
  p.stats.forEach((s, i) => {
    const column: Box = {
      x: box.x + i * (columnWidth + GUTTER),
      y: top,
      width: columnWidth,
      height: pairHeight,
    }
    const value = centred(
      s.value,
      lit && !s.highlight ? VALUE_BACK : VALUE,
      column,
      top
    )
    const label = centred(
      s.label,
      LABEL,
      column,
      top + VALUE.sizePx * VALUE.lineHeight + LABEL_GAP
    )
    if (value === null) problems.push(`number ${i + 1}: it doesn't fit`)
    if (label === null) problems.push(`number ${i + 1}: its label doesn't fit`)
    if (value !== null && label !== null)
      items.push({ blocks: [value, label], atMs: times[i] ?? 0 })
  })
  if (p.line !== "") {
    const line = setText(
      p.line,
      LINE,
      { x: box.x, y: top + pairHeight + GUTTER, width: box.width },
      1
    )
    if (line === null) problems.push("the line doesn't fit")
    else items.push({ blocks: [line], atMs: times[2] ?? 0 })
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    value: { heading: heading.value, stamp: stamp.value, items },
  }
}

/** The pair `t` ms into its scene: what has appeared so far. */
export function statPairAt(d: StatPairDrawing, t: number): StatPairFrame {
  const items = d.items.flatMap((it, item) => {
    if (t < it.atMs) return []
    const { opacity, risePx } = appearing(t, it.atMs)
    return [
      { item, opacity, blocks: it.blocks.map((b) => movedBlock(b, 0, risePx)) },
    ]
  })
  return { heading: d.heading, stamp: d.stamp, items }
}

/** The boxes the card covers: its heading, what has appeared and its stamp. */
export const statPairBoxes = (f: StatPairFrame): ReadonlyArray<Box> => [
  ...textBoxes(f.heading),
  ...f.items.flatMap((i) => i.blocks.map((b) => b.box)),
  f.stamp.box,
]
