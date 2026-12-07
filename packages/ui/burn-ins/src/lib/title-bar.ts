/**
 * The title bar (PDIP2, #3668), design `sideline-v1`: a video's title, the
 * section it is in, and its tally chips (a conversation essay's touchdowns,
 * flags and offsets), across the top of every sideline scene. It is drawn
 * over the whole video, so it holds one region, `title-bar`, which has the
 * same box in every sideline layout (`./geometry`), and never jumps between
 * scenes.
 *
 * The bar changes only at the moments its params name: from each `fromMs`
 * on it shows that state's section and counts, until the next. Every word
 * is set on one row at the largest size that fits its column, down to a
 * floor (`fitLine`), and the bar is refused, by name, when one doesn't.
 */

import { z } from "zod"

import type { Box, SidelineGeometry } from "./geometry"
import type { Panel, TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, fitLine, widthOf, type TextBlock } from "./text"

export const TITLE_BAR_DESIGNS = ["sideline-v1"] as const

/** The colours a chip may take: a closed list, so every bar reads alike. */
const TONES = ["green", "yellow", "violet"] as const
type ChipTone = (typeof TONES)[number]
const CHIP_TONES: Readonly<Record<ChipTone, string>> = {
  green: "#3ddc84",
  yellow: "#ffd200",
  violet: "#c3a6ff",
}

const BAR_FILL = "#0d2416"
const RULE_FILL = "#aa0000"
const TITLE_INK = "#ffffff"
const SECTION_INK = "#9fb7c8"
/** The chip's ground: its tone at 18%. */
const CHIP_GROUND = "2e"

const MAX_CHIPS = 4

export const TitleBarParamsSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(120),
    chips: z
      .array(
        z.strictObject({
          label: z.string().trim().min(1).max(12),
          tone: z.enum(TONES),
        })
      )
      .min(1)
      .max(MAX_CHIPS),
    /** What the bar shows from each moment on, in ms after it starts, the first from the start. */
    states: z
      .array(
        z.strictObject({
          fromMs: z.number().nonnegative(),
          section: z.string().trim().min(1).max(60),
          counts: z.array(z.number().int().nonnegative().max(999)),
        })
      )
      .min(1),
  })
  .refine((p) => p.states[0]?.fromMs === 0, {
    message: "the first state starts at 0 ms",
    path: ["states"],
  })
  .refine(
    (p) =>
      p.states.every(
        (s, i) => i === 0 || s.fromMs > (p.states[i - 1]?.fromMs ?? 0)
      ),
    { message: "each state starts after the one before", path: ["states"] }
  )
  .refine((p) => p.states.every((s) => s.counts.length === p.chips.length), {
    message: "each state counts every chip",
    path: ["states"],
  })

export type TitleBarParams = z.infer<typeof TitleBarParamsSchema>

/** In the frame's pixels; the 16:9 video's shorter side is 1080 (`./geometry`). */
const BAR_HEIGHT = 80
const CHIP = { width: 148, height: 44, gap: 16, radius: 22 } as const
const COLUMN_GAP = 32
/** The title's share of the room the chips leave. */
const TITLE_SHARE = 0.6
const TITLE = barlow(800, 34, TITLE_INK, 1)
const TITLE_FLOOR = 26
const SECTION = barlow(600, 30, SECTION_INK, 1)
const SECTION_FLOOR = 24
const CHIP_TEXT_PX = 28
const CHIP_FLOOR = 22
const CHIP_INSET = 12

type TitleBarState = {
  readonly fromMs: number
  readonly section: TextBlock
  readonly chips: ReadonlyArray<TextBlock>
}

/** The bar drawn once, for `frameAt` to time. */
export type TitleBarDrawing = {
  readonly panels: ReadonlyArray<Panel>
  readonly title: TextBlock
  readonly states: ReadonlyArray<TitleBarState>
}

export type TitleBarFrame = TextFrame

const flat = (box: Box, fill: string, radiusPx = 0): Panel => ({
  box,
  fill,
  edge: "transparent",
  edgePx: 0,
  radiusPx,
})

/** `block` moved down so it sits in the middle of the bar. */
const centredIn = (block: TextBlock, top: number): TextBlock => ({
  ...block,
  box: { ...block.box, y: top + (BAR_HEIGHT - block.box.height) / 2 },
})

/** A chip's words, the largest that fit, centred on the chip in a bar from `top`. */
function chipText(
  text: string,
  tone: ChipTone,
  chip: Box,
  top: number
): TextBlock | null {
  const style = barlow(800, CHIP_TEXT_PX, CHIP_TONES[tone], 1)
  const inner = chip.width - 2 * CHIP_INSET
  const block = fitLine(
    text,
    style,
    { x: chip.x, y: 0, width: inner },
    CHIP_FLOOR
  )
  if (block === null) return null
  // One pixel over the measure, so the row never wraps in the browser.
  const width = Math.ceil(widthOf(text, block.style)) + 1
  return centredIn(
    {
      ...block,
      box: { ...block.box, x: chip.x + (chip.width - width) / 2, width },
    },
    top
  )
}

export function drawTitleBar(
  p: TitleBarParams,
  g: SidelineGeometry
): Parsed<TitleBarDrawing> {
  const bar = g.regions["title-bar"]
  const safe = g.safeArea
  const chipsWidth = p.chips.length * (CHIP.width + CHIP.gap) - CHIP.gap
  const chipsX = safe.x + safe.width - chipsWidth
  const room = chipsX - COLUMN_GAP - safe.x
  const titleWidth = Math.floor(room * TITLE_SHARE)
  const sectionX = safe.x + titleWidth + COLUMN_GAP
  const sectionWidth = chipsX - COLUMN_GAP - sectionX
  const chipTop = bar.y + (BAR_HEIGHT - CHIP.height) / 2
  const chips = p.chips.map((c, i) => ({
    ...c,
    box: {
      x: chipsX + i * (CHIP.width + CHIP.gap),
      y: chipTop,
      width: CHIP.width,
      height: CHIP.height,
    },
  }))

  const title = fitLine(
    p.title,
    TITLE,
    { x: safe.x, y: 0, width: titleWidth },
    TITLE_FLOOR
  )
  if (title === null) return { ok: false, problems: ["the title doesn't fit"] }

  const problems: Array<string> = []
  const states = p.states.flatMap((s) => {
    const section = fitLine(
      s.section,
      SECTION,
      { x: sectionX, y: 0, width: sectionWidth },
      SECTION_FLOOR
    )
    if (section === null)
      problems.push(`the section "${s.section}" doesn't fit`)
    const texts = chips.map((c, i) => {
      const words = `${c.label} ${s.counts[i] ?? 0}`
      const block = chipText(words, c.tone, c.box, bar.y)
      if (block === null) problems.push(`the chip "${words}" doesn't fit`)
      return block
    })
    const set = texts.flatMap((t) => (t === null ? [] : [t]))
    return section === null || set.length < texts.length
      ? []
      : [{ fromMs: s.fromMs, section: centredIn(section, bar.y), chips: set }]
  })
  if (problems.length > 0)
    return { ok: false, problems: [...new Set(problems)] }

  return {
    ok: true,
    value: {
      panels: [
        flat({ ...bar, height: BAR_HEIGHT }, BAR_FILL),
        flat(
          { ...bar, y: bar.y + BAR_HEIGHT, height: bar.height - BAR_HEIGHT },
          RULE_FILL
        ),
        ...chips.map((c) =>
          flat(c.box, `${CHIP_TONES[c.tone]}${CHIP_GROUND}`, CHIP.radius)
        ),
      ],
      title: centredIn(title, bar.y),
      states,
    },
  }
}

/** The bar `t` ms after it starts: the last state that has begun. */
export function titleBarAt(d: TitleBarDrawing, t: number): TitleBarFrame {
  const state =
    [...d.states].reverse().find((s) => s.fromMs <= t) ?? d.states[0]
  return {
    panels: d.panels,
    blocks:
      state === undefined
        ? [d.title]
        : [d.title, state.section, ...state.chips],
  }
}
