/**
 * Where a caption sits in a frame, in that frame's pixels: centred at the
 * bottom of its band. In the cards layout the band is the safe area's
 * bottom (`../geometry`), in the lower third; in a sideline layout it is
 * the `captions` region (PDIP2), and beside a guide's phone the band next
 * to it (C2742). Under a card a character points at it is the lower third
 * between the cast's two places (C2967). The theme is the one sized for the frame
 * (`sizedFor`). A look with a speaker chip puts it over the caption's left
 * edge, in whose colour, when the line names its speaker.
 */

import type { Box, Geometry } from "@burn-ins/lib/geometry"
import type { HasText, Measure } from "@burn-ins/lib/lines"
import {
  barlow,
  rowText,
  setText,
  widthOf,
  type TextBlock,
} from "@burn-ins/lib/text"
import { WHOSE_TONES } from "@burn-ins/lib/whose"

import type { CaptionTheme } from "./theme"
import type { Speaker } from "./timing"

/** The layouts captions are drawn in, each with its band. */
export type CaptionGeometry =
  | Geometry
  | Geometry<"sideline-talk">
  | Geometry<"sideline-card">
  | Geometry<"beside">
  | Geometry<"cast-cards">

/** How far above the safe area's bottom edge a caption's box ends. */
const CAPTION_LIFT_PX = 48

/** How far above the `captions` region's bottom edge, in a sideline layout. */
const SIDELINE_LIFT_PX = 8

/** Where a caption may sit: across `x` and `width`, ending at `bottom`. */
type Band = {
  readonly x: number
  readonly width: number
  readonly bottom: number
}

function bandOf(g: CaptionGeometry): Band {
  if (g.layout === "cards") {
    const safe = g.safeArea
    return {
      x: safe.x,
      width: safe.width,
      bottom: safe.y + safe.height - CAPTION_LIFT_PX,
    }
  }
  if (g.layout === "cast-cards") {
    // As high as in the cards layout, so a caption holds still between them.
    const r = g.regions["cast-captions"]
    return {
      x: r.x,
      width: r.width,
      bottom: r.y + r.height - CAPTION_LIFT_PX,
    }
  }
  const r =
    g.layout === "beside" ? g.regions["beside-captions"] : g.regions.captions
  return { x: r.x, width: r.width, bottom: r.y + r.height - SIDELINE_LIFT_PX }
}

/** How much a look's speaker chip adds above a caption; 0 for none. */
const chipRoom = (theme: CaptionTheme): number =>
  theme.speaker === undefined ? 0 : theme.speaker.heightPx + theme.speaker.gapPx

const padX = (theme: CaptionTheme): number => theme.plate?.padXPx ?? 0
const padY = (theme: CaptionTheme): number => theme.plate?.padYPx ?? 0

/**
 * A line's width in the theme's type at its size, from the font's advance
 * widths, against the safe area's width less the plate and the outline.
 */
export const measureFor = (
  theme: CaptionTheme,
  geometry: CaptionGeometry
): Measure => ({
  widthOf: (row: ReadonlyArray<HasText>) =>
    widthOf(rowText(row), theme.font, theme.font.letterSpacingEm),
  limit: bandOf(geometry).width - 2 * padX(theme) - theme.strokePx,
})

const heightOf = (
  rows: number,
  lineHeightPx: number,
  theme: CaptionTheme
): number => rows * lineHeightPx + 2 * padY(theme) + theme.strokePx

/**
 * The highest a caption of `rows` rows reaches in `theme`, its speaker chip
 * included: its type at full size, since a long line only ever shrinks it
 * (`layoutCaption`).
 */
export const captionTop = (
  rows: number,
  theme: CaptionTheme,
  geometry: CaptionGeometry
): number =>
  bandOf(geometry).bottom -
  heightOf(rows, theme.font.sizePx * theme.font.lineHeight, theme) -
  chipRoom(theme)

/** A speaker's chip: its ground, in whose colour, and the name on it. */
type SpeakerChip = {
  readonly box: Box
  readonly ground: string
  readonly radiusPx: number
  readonly name: TextBlock
}

export type CaptionLayout = {
  /** The bound the caption is drawn inside; its text is centred in it. */
  readonly box: Box
  readonly fontPx: number
  readonly lineHeightPx: number
  /** Who says it, over its left edge, when the look and the line name them. */
  readonly chip?: SpeakerChip
}

/** The chip naming `speaker` over a caption whose box is `under`, or null when the look has none or it doesn't fit. */
function chipOver(
  speaker: Speaker,
  theme: CaptionTheme,
  under: Box,
  band: Band
): SpeakerChip | null {
  const look = theme.speaker
  if (look === undefined) return null
  const style = { ...barlow(800, look.sizePx, look.ink, 1), uppercase: true }
  const room = band.x + band.width - under.x - 2 * look.padXPx
  // One pixel over the measure, so the name never wraps in the browser.
  const width = Math.ceil(widthOf(speaker.name, style)) + 1
  if (width > room) return null
  const top = under.y - look.gapPx - look.heightPx
  const name = setText(
    speaker.name,
    style,
    {
      x: under.x + look.padXPx,
      y: top + (look.heightPx - look.sizePx) / 2,
      width,
    },
    1
  )
  if (name === null) return null
  return {
    box: {
      x: under.x,
      y: top,
      width: width + 2 * look.padXPx,
      height: look.heightPx,
    },
    ground: WHOSE_TONES[speaker.whose],
    radiusPx: look.radiusPx,
    name,
  }
}

/**
 * The box for a caption's lines. A line too long for the theme's size (one
 * word wider than a line) shrinks the type until it fits, so a caption never
 * leaves the safe area.
 */
export function layoutCaption(
  rows: ReadonlyArray<ReadonlyArray<HasText>>,
  theme: CaptionTheme,
  geometry: CaptionGeometry,
  speaker?: Speaker
): CaptionLayout {
  const { widthOf: rowPx, limit } = measureFor(theme, geometry)
  const band = bandOf(geometry)
  const longest = Math.max(1, ...rows.map(rowPx))
  const scale = Math.min(1, limit / longest)
  const fontPx = theme.font.sizePx * scale
  const lineHeightPx = fontPx * theme.font.lineHeight
  // `min` because `longest * (limit / longest)` can round above `limit`.
  const width =
    Math.min(limit, longest * scale) + 2 * padX(theme) + theme.strokePx
  const height = heightOf(rows.length, lineHeightPx, theme)
  const box = {
    x: band.x + (band.width - width) / 2,
    y: band.bottom - height,
    width,
    height,
  }
  const chip =
    speaker === undefined ? null : chipOver(speaker, theme, box, band)
  return {
    box,
    fontPx,
    lineHeightPx,
    ...(chip === null ? {} : { chip }),
  }
}
