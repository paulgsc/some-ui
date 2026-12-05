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
 * It never cuts text or covers it: `prepare` refuses, naming it, an axis
 * name that doesn't fit, a point's label with no room beside its dot clear
 * of every other dot and name, and a point outside its axes' bounds.
 */

import { z } from "zod"

import { BAR_BACK, BAR_COLOURS, panel } from "./bars"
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
import { inside, overlaps, type Box, type Geometry } from "./geometry"
import { INK, textBoxes, type Panel, type TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import {
  barlow,
  setText,
  widthOf,
  type TextBlock,
  type TextStyle,
} from "./text"

export const SCATTER_DESIGNS = ["scatter-v1"] as const

/** How many points a scatter draws at most. */
const POINTS_MOST = 40

const AxisSchema = z
  .strictObject({
    /** What grows along it, said at its far end. */
    name: z.string().trim().min(1),
    from: z.number(),
    to: z.number(),
  })
  .refine((a) => a.from < a.to, "an axis ends before it starts")
  .refine(
    (a) => Number.isFinite(a.to - a.from),
    "an axis spans too far to draw"
  )

const PointSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  /** Its name, drawn beside it; a point without one is drawn unnamed. */
  label: z.string().trim().default(""),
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
const LABEL_GAP = 10
/** The band above the plot the y axis's name sits in, and the one under it for the x's. */
const NAME_BAND = AXIS_NAME.sizePx * AXIS_NAME.lineHeight + LABEL_GAP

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

/** `text` on one row at its own width, at `x`, `y`. */
const oneRow = (
  text: string,
  style: TextStyle,
  x: number,
  y: number
): TextBlock | null =>
  setText(text, style, { x, y, width: Math.ceil(widthOf(text, style)) + 1 }, 1)

export function drawScatter(
  p: ScatterParams,
  g: Geometry
): Parsed<ScatterDrawing> {
  const heading = cardHeading(p, g)
  if (!heading.ok) return heading
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  const words = [
    plainWordsProblem("the x axis", p.x.name),
    plainWordsProblem("the y axis", p.y.name),
    ...p.points.map((pt, i) => plainWordsProblem(`point ${i + 1}`, pt.label)),
  ].filter((w): w is string => w !== null)
  if (words.length > 0) return { ok: false, problems: words }

  const box = cardBody(g)
  const problems: Array<string> = []
  // The axes: the y's name in a band above them, the x's in one below.
  const area: Box = {
    x: box.x,
    y: box.y + NAME_BAND,
    width: box.width,
    height: box.height - 2 * NAME_BAND,
  }
  const yName = oneRow(p.y.name, AXIS_NAME, area.x, box.y)
  const xWidth = Math.ceil(widthOf(p.x.name, AXIS_NAME)) + 1
  const xName = oneRow(
    p.x.name,
    AXIS_NAME,
    area.x + area.width - xWidth,
    area.y + area.height + LABEL_GAP
  )
  if (yName === null || !inside(yName.box, box))
    problems.push("the y axis's name doesn't fit")
  if (xName === null || !inside(xName.box, box))
    problems.push("the x axis's name doesn't fit")
  // The plot keeps half the largest dot inside the axes' area on every side.
  const plot: Box = {
    x: area.x + DOT_LIT / 2,
    y: area.y + DOT_LIT / 2,
    width: area.width - DOT_LIT,
    height: area.height - DOT_LIT,
  }
  const axes: TextFrame = {
    panels: [
      panel(
        {
          x: area.x,
          y: area.y + area.height - AXIS_PX,
          width: area.width,
          height: AXIS_PX,
        },
        INK.edge,
        0
      ),
      panel(
        {
          x: area.x,
          y: area.y,
          width: AXIS_PX,
          height: area.height,
        },
        INK.edge,
        0
      ),
    ],
    blocks: [yName, xName].filter((b): b is TextBlock => b !== null),
  }

  const placed = p.points.map((pt, i) => {
    const out =
      pt.x < p.x.from || pt.x > p.x.to || pt.y < p.y.from || pt.y > p.y.to
    if (out) problems.push(`point ${i + 1}: it lies outside the axes`)
    const cx = plot.x + ((pt.x - p.x.from) / (p.x.to - p.x.from)) * plot.width
    const cy =
      plot.y +
      plot.height -
      ((pt.y - p.y.from) / (p.y.to - p.y.from)) * plot.height
    const size = pt.highlight ? DOT_LIT : DOT
    const fill = pt.highlight
      ? BAR_COLOURS[0]
      : pt.label === ""
        ? BAR_BACK
        : INK.text
    return {
      pt,
      i,
      cx,
      cy,
      size,
      dot: panel(
        { x: cx - size / 2, y: cy - size / 2, width: size, height: size },
        fill,
        size / 2
      ),
    }
  })
  // Each name right of its dot, else left, else raised: inside the body, clear of
  // the axes, every dot and every name placed before it.
  const taken: Array<Box> = [
    ...axes.panels.map((a) => a.box),
    ...axes.blocks.map((b) => b.box),
    ...placed.map((d) => d.dot.box),
  ]
  const names: Array<TextBlock> = []
  for (const { pt, i, cx, cy, size, dot } of placed) {
    if (pt.label === "") continue
    const width = Math.ceil(widthOf(pt.label, NAME)) + 1
    const height = NAME.sizePx * NAME.lineHeight
    const xs = [cx + size / 2 + LABEL_GAP, cx - size / 2 - LABEL_GAP - width]
    // Level with the dot, else raised above it (a point on the x axis).
    const ys = [cy - height / 2, cy - size / 2 - height]
    const name = ys
      .flatMap((y) => xs.map((x) => oneRow(pt.label, NAME, x, y)))
      .find(
        (b): b is TextBlock =>
          b !== null &&
          inside(b.box, box) &&
          taken.every((t) => t === dot.box || !overlaps(b.box, t))
      )
    if (name === undefined) {
      problems.push(`point ${i + 1}: its label doesn't fit beside it`)
      continue
    }
    names.push(name)
    taken.push(name.box)
  }
  if (problems.length > 0) return { ok: false, problems }
  const [dotsAtMs = 0, namesAtMs = 0] = itemTimes([p.atMs, undefined])
  // The highlighted point last, so it is drawn over the rest.
  const dots = [...placed]
    .sort((a, b) => Number(a.pt.highlight) - Number(b.pt.highlight))
    .map((d) => d.dot)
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
  const dots = appearing(t, d.dotsAtMs)
  const names = appearing(t, d.namesAtMs)
  return {
    heading: d.heading,
    stamp: d.stamp,
    axes: d.axes,
    dots: { opacity: dots.opacity, panels: t < d.dotsAtMs ? [] : d.dots },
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
