/**
 * The scatter card (PDIP3, #3665), design `scatter-v1`: a card's kicker and
 * title in the header, and in the body up to forty points on two axes, each
 * axis named at its end ("BREAKS THE PLAY MORE →"). The points come in
 * together, then the labelled ones' names.
 *
 * Its marks follow the dataviz method: every point is one slate
 * (`BAR_BACK`), a labelled point the text's ink, and the one point the card
 * is about (`highlight`) the chart palette's first colour; the axes are the
 * panels' edge colour, and every word is in the cards' ink. Its values come
 * from the cut list, which names their source in its stamp.
 *
 * It never cuts text: `prepare` refuses, naming it, an axis name or a
 * point's label that doesn't fit inside the body, and a point outside its
 * axes' bounds.
 */

import { z } from "zod"

import { BAR_BACK, BAR_COLOURS } from "./bars"
import {
  appearing,
  cardBody,
  cardHeading,
  CardHeadSchema,
  drawStamp,
  ItemAtSchema,
  itemTimes,
  movedBlock,
  wordsProblem,
  type StampLine,
} from "./cards"
import type { Box, Geometry } from "./geometry"
import { INK, textBoxes, type Panel, type TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, setText, widthOf, type TextBlock } from "./text"

export const SCATTER_DESIGNS = ["scatter-v1"] as const

/** How many points a scatter draws at most. */
const POINTS_MOST = 40

const AxisSchema = z
  .strictObject({
    /** What grows along it, said at its far end. */
    name: z.string().min(1),
    from: z.number(),
    to: z.number(),
  })
  .refine((a) => a.from < a.to, "an axis ends before it starts")

const PointSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  /** Its name, drawn beside it; a point without one is drawn unnamed. */
  label: z.string().default(""),
  highlight: z.boolean().default(false),
})

export const ScatterParamsSchema = z
  .strictObject({
    ...CardHeadSchema.shape,
    x: AxisSchema,
    y: AxisSchema,
    points: z.array(PointSchema).min(1).max(POINTS_MOST),
    /** When the points come in; the labels a gap after. */
    atMs: ItemAtSchema,
  })
  .refine((p) => p.points.filter((s) => s.highlight).length <= 1, {
    message: "more than one point is highlighted; one is",
    path: ["points"],
  })

export type ScatterParams = z.infer<typeof ScatterParamsSchema>

/** In the frame's pixels; both frames' shorter side is 1080 (`./geometry`). */
const AXIS_NAME = barlow(800, 24, INK.muted, 1.2)
const NAME = barlow(800, 26, INK.text, 1.2)
const DOT = 18
const DOT_LIT = 28
const AXIS_PX = 2
/** Room kept left of the plot for the y axis's name, and under it for the x's. */
const MARGIN = 44
const LABEL_GAP = 10

/** The scatter drawn once, for `scatterAt` to time. */
export type ScatterDrawing = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  /** The axes' lines and names. */
  readonly axes: TextFrame
  readonly dots: ReadonlyArray<Panel>
  readonly names: ReadonlyArray<TextBlock>
  readonly dotsAtMs: number
  readonly namesAtMs: number
}

export type ScatterFrame = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly axes: TextFrame
  readonly dots: {
    readonly opacity: number
    readonly panels: ReadonlyArray<Panel>
  }
  readonly names: {
    readonly opacity: number
    readonly blocks: ReadonlyArray<TextBlock>
  }
}

const dot = (cx: number, cy: number, size: number, fill: string): Panel => ({
  box: { x: cx - size / 2, y: cy - size / 2, width: size, height: size },
  fill,
  edge: fill,
  edgePx: 0,
  radiusPx: size / 2,
})

const inside = (b: Box, outer: Box): boolean =>
  b.x >= outer.x &&
  b.y >= outer.y &&
  b.x + b.width <= outer.x + outer.width &&
  b.y + b.height <= outer.y + outer.height

export function drawScatter(
  p: ScatterParams,
  g: Geometry
): Parsed<ScatterDrawing> {
  const heading = cardHeading(p, g)
  if (!heading.ok) return heading
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  const plain = (what: string, text: string): string | null =>
    wordsProblem(what, text, { what, text: "" })
  const words = [
    plain("the x axis", p.x.name),
    plain("the y axis", p.y.name),
    ...p.points.map((pt, i) => plain(`point ${i + 1}`, pt.label)),
  ].filter((w): w is string => w !== null)
  if (words.length > 0) return { ok: false, problems: words }

  const box = cardBody(g)
  const problems: Array<string> = []
  const plot: Box = {
    x: box.x + MARGIN,
    y: box.y,
    width: box.width - MARGIN,
    height: box.height - MARGIN,
  }
  const at = (pt: { x: number; y: number }): { cx: number; cy: number } => ({
    cx: plot.x + ((pt.x - p.x.from) / (p.x.to - p.x.from)) * plot.width,
    cy:
      plot.y +
      plot.height -
      ((pt.y - p.y.from) / (p.y.to - p.y.from)) * plot.height,
  })

  const axes: { panels: Array<Panel>; blocks: Array<TextBlock> } = {
    panels: [
      {
        box: {
          x: plot.x,
          y: plot.y + plot.height - AXIS_PX / 2,
          width: plot.width,
          height: AXIS_PX,
        },
        fill: INK.edge,
        edge: INK.edge,
        edgePx: 0,
        radiusPx: 0,
      },
      {
        box: {
          x: plot.x - AXIS_PX / 2,
          y: plot.y,
          width: AXIS_PX,
          height: plot.height,
        },
        fill: INK.edge,
        edge: INK.edge,
        edgePx: 0,
        radiusPx: 0,
      },
    ],
    blocks: [],
  }
  // The x axis's name under its far end; the y axis's beside its top.
  const xWidth = Math.ceil(widthOf(p.x.name, AXIS_NAME)) + 1
  const xName = setText(
    p.x.name,
    AXIS_NAME,
    {
      x: plot.x + plot.width - xWidth,
      y: plot.y + plot.height + LABEL_GAP,
      width: xWidth,
    },
    1
  )
  if (xName === null || xWidth > plot.width)
    problems.push("the x axis's name doesn't fit")
  else axes.blocks.push(xName)
  const yWidth = Math.ceil(widthOf(p.y.name, AXIS_NAME)) + 1
  const yName = setText(
    p.y.name,
    AXIS_NAME,
    { x: plot.x + LABEL_GAP, y: plot.y, width: yWidth },
    1
  )
  if (yName === null || yWidth > plot.width - LABEL_GAP)
    problems.push("the y axis's name doesn't fit")
  else axes.blocks.push(yName)

  const dots: Array<Panel> = []
  const names: Array<TextBlock> = []
  // The highlighted point last, so it is drawn over the rest.
  const order = p.points
    .map((pt, i) => ({ pt, i }))
    .sort((a, b) => Number(a.pt.highlight) - Number(b.pt.highlight))
  for (const { pt, i } of order) {
    if (pt.x < p.x.from || pt.x > p.x.to || pt.y < p.y.from || pt.y > p.y.to) {
      problems.push(`point ${i + 1}: it lies outside the axes`)
      continue
    }
    const { cx, cy } = at(pt)
    const size = pt.highlight ? DOT_LIT : DOT
    dots.push(
      dot(
        cx,
        cy,
        size,
        pt.highlight ? BAR_COLOURS[0] : pt.label === "" ? BAR_BACK : INK.text
      )
    )
    if (pt.label === "") continue
    // Right of the dot, else left of it, wholly inside the body.
    const width = Math.ceil(widthOf(pt.label, NAME)) + 1
    const y = cy - (NAME.sizePx * NAME.lineHeight) / 2
    const right = setText(
      pt.label,
      NAME,
      { x: cx + size / 2 + LABEL_GAP, y, width },
      1
    )
    const left = setText(
      pt.label,
      NAME,
      { x: cx - size / 2 - LABEL_GAP - width, y, width },
      1
    )
    const name =
      [right, left].find((b) => b !== null && inside(b.box, box)) ?? null
    if (name === null) problems.push(`point ${i + 1}: its label doesn't fit`)
    else names.push(name)
  }
  if (problems.length > 0) return { ok: false, problems }
  const [dotsAtMs = 0, namesAtMs = 0] = itemTimes([p.atMs, undefined])
  return {
    ok: true,
    value: {
      heading: heading.value,
      stamp: stamp.value,
      axes,
      dots,
      names,
      dotsAtMs,
      namesAtMs,
    },
  }
}

/** The scatter `t` ms into its scene: the points, then their names, once each has appeared. */
export function scatterAt(d: ScatterDrawing, t: number): ScatterFrame {
  const shown = (atMs: number): { opacity: number; risePx: number } =>
    t < atMs ? { opacity: 0, risePx: 0 } : appearing(t, atMs)
  const dots = shown(d.dotsAtMs)
  const names = shown(d.namesAtMs)
  return {
    heading: d.heading,
    stamp: d.stamp,
    axes: d.axes,
    dots: {
      opacity: dots.opacity,
      panels: t < d.dotsAtMs ? [] : d.dots,
    },
    names: {
      opacity: names.opacity,
      blocks:
        t < d.namesAtMs
          ? []
          : d.names.map((b) => movedBlock(b, 0, names.risePx)),
    },
  }
}

/** The boxes the card covers: its heading, axes, what has appeared and its stamp. */
export const scatterBoxes = (f: ScatterFrame): ReadonlyArray<Box> => [
  ...textBoxes(f.heading),
  ...textBoxes(f.axes),
  ...f.dots.panels.map((p) => p.box),
  ...f.names.blocks.map((b) => b.box),
  f.stamp.box,
]
