/**
 * The cheat-sheet card (CARDS3, #2468), design `sheet-v1`: a card's kicker
 * and title in the header, and in the body a row per task, each a panel
 * holding its status badge (`./badge`), the task's name, its command in the
 * cards' monospace (`./mono`) and an optional note under the command. Rows
 * appear one at a time and hold.
 *
 * A row sets its task and command side by side, or, when they don't fit
 * there (the 9:16 frame's narrower body), the task above the command. One
 * that doesn't fit either way is refused, naming the row, as is one that
 * gives a value (`./cards`' values rule) or uses a character the monospace
 * lacks. While a row's badge spells itself out, the row's words move aside
 * for it, as a terminal's line does.
 *
 * The rows run down one column while they fit its height. When they don't,
 * a body wide enough for two (the 16:9 frame's) sets them in two, the
 * first half on the left, each row side by side with its note under the
 * whole row; a row whose command can't sit beside its task there is
 * refused, naming it (CHEAT, C1400).
 *
 * CH1: up to `MOST_ROWS`, the schema's bound, a sheet whose rows are each
 * one that holds at every count in its frame (`holdsAtEveryCount`), at
 * their default times, is never refused for fitting: a refusal it can still
 * meet is its heading's or stamp's own, or a row's words (a value, a
 * character the type lacks), the same at any count. Its Tolerance: a sheet
 * with any other row may be refused for fitting, only by that row's
 * number; and a sheet whose rows are given times out of order is outside
 * it (`__tests__/cheat-sheet.test.ts`, "CH1"). CH1 is a promise about
 * `sheet-v1`'s rows, which carry none of `sheet-v2`'s parts.
 *
 * Design `sheet-v2`, the pause card (#2980, the owner's pick of the
 * explainer's look, C2671): the sheet an explainer shows while the listener
 * pauses to act. Over its rows, what the steps assume the listener's
 * machine already has (`assumes`); on each row, over its task, its step's
 * number and the device it happens on (`on`), and under its command what the command does
 * and what it doesn't (`does`, `doesnt`), each said in words, never by
 * colour alone. A pause card with few steps is drawn larger (`GROWTH`, C2743),
 * as large as its body holds in one column: it is read from a chair, and acted
 * on. `sheet-v1` refuses a sheet that gives any of them, as
 * `bars-v1` refuses a highlight, and the sheet is drawn in `sheet-v2`.
 */

import { z } from "zod"

import {
  badgeAt,
  BadgeStateSchema,
  openness,
  openReach,
  openWidth,
  type BadgeMark,
} from "./badge"
import {
  appearing,
  badgesOpening,
  CARD_INK,
  cardBody,
  cardHeading,
  CardHeadSchema,
  drawStamp,
  ITEM,
  ItemAtSchema,
  itemTimes,
  moved,
  movedBlock,
  plainWordsProblem,
  wordsProblem,
  type Command,
  type CommandType,
  type StampLine,
} from "./cards"
import type { Box, Geometry } from "./geometry"
import { INK, textBoxes, type TextFrame } from "./journal"
import { monoWidth } from "./mono"
import type { Parsed } from "./parsed"
import {
  barlow,
  setText,
  widthOf,
  type TextBlock,
  type TextStyle,
} from "./text"
import { WORDS } from "./words"

export const CHEAT_SHEET_DESIGNS = ["sheet-v1", "sheet-v2"] as const
export type CheatSheetDesign = (typeof CHEAT_SHEET_DESIGNS)[number]

const RowSchema = z.strictObject({
  badge: BadgeStateSchema.optional(),
  task: z.string().min(1),
  command: z.string().min(1),
  note: z.string().default(""),
  /** `sheet-v2`: the device the step happens on. */
  on: z.enum(["laptop", "phone"]).optional(),
  /** `sheet-v2`: what the command does. */
  does: z.string().default(""),
  /** `sheet-v2`: what it doesn't do, so the listener knows it is safe. */
  doesnt: z.string().default(""),
  atMs: ItemAtSchema,
})

/**
 * The most rows a sheet holds: three to a column of the 16:9 frame's body,
 * the most whose side-by-side rows, each with a note of two lines, fit its
 * height with the last one's rise (C1400). A policy limit: move it with the
 * design that holds it.
 */
export const MOST_ROWS = 6

export const CheatSheetParamsSchema = z.strictObject({
  ...CardHeadSchema.shape,
  rows: z.array(RowSchema).min(1).max(MOST_ROWS),
  /** `sheet-v2`: what the steps assume the listener's machine already has. */
  assumes: z.string().default(""),
})

export type CheatSheetParams = z.infer<typeof CheatSheetParamsSchema>
type Row = CheatSheetParams["rows"][number]

/** In the frame's pixels; both frames' shorter side is 1080 (`./geometry`). */
const TASK = barlow(600, 28, INK.text, 1.3)
const NOTE = barlow(600, 20, INK.muted, 1.3)
/** `sheet-v2`'s step label, its number and device, over a row's task. */
const ON = barlow(600, 18, INK.accent, 1.3)
/** `sheet-v2`'s lines under a command: what it does, and what it doesn't. */
const DOES = barlow(600, 20, CARD_INK.does, 1.3)
const DOESNT = barlow(600, 20, CARD_INK.doesnt, 1.3)
const COMMAND_PX = 24
const COMMAND_LINE = COMMAND_PX * 1.3
const PAD = 10
const ROW_GAP = 10
const BADGE_PX = 26
const BADGE_COLUMN = BADGE_PX + 18
const TASK_WIDTH = 320
const COLUMN_GAP = 24
/** Between the sheet's two columns, where it has two. */
const SHEET_GAP = 40
/**
 * The narrowest column a sheet is set in: room for the badge, the task,
 * and a command of ten letters beside it.
 */
const NARROWEST =
  2 * PAD + BADGE_COLUMN + TASK_WIDTH + COLUMN_GAP + 10 * COMMAND_PX * 0.6

/**
 * How much larger a pause card's steps may be drawn, tried from the largest
 * (C2743). Policy, moved with the design.
 */
const GROWTH: ReadonlyArray<number> = [1.7, 1.55, 1.4, 1.25, 1.1]

/** The steps drawn `k` times their size, from `x`, `y`: every box in them is as laid, before it. */
type Grown = { readonly k: number; readonly x: number; readonly y: number }

type RowDrawing = {
  readonly panel: Box
  /** Where the badge's glyph sits. */
  readonly badgeX: number
  readonly badgeY: number
  readonly badge: Row["badge"]
  readonly opens: boolean
  readonly atMs: number
  readonly task: TextBlock
  readonly command: Command
  readonly note: TextBlock | null
} & PauseParts

/**
 * What only `sheet-v2` draws on a row: undefined, never null, when it has
 * none, so a `sheet-v1` sheet's frames are what they were before it
 * (`__tests__/cards-golden.test.ts`).
 */
type PauseParts = {
  /** The device label over the task. */
  readonly on: TextBlock | undefined
  /** Under the note, what the command does, and what it doesn't. */
  readonly does: TextBlock | undefined
  readonly doesnt: TextBlock | undefined
}

/** The sheet drawn once, for `frameAt` to time. */
export type CheatSheetDrawing = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly rows: ReadonlyArray<RowDrawing>
  /** `sheet-v2`: what the steps assume, over the rows; there from the start. */
  readonly assumes: TextBlock | undefined
  /** `sheet-v2`: how its assumes and rows are drawn larger; undefined as laid. */
  readonly grown: Grown | undefined
}

type SheetRow = {
  readonly row: number
  readonly panel: Box
  readonly opacity: number
  readonly badge: BadgeMark | null
  readonly task: TextBlock
  readonly command: Command
  readonly note: TextBlock | null
} & PauseParts

export type CheatSheetFrame = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly rows: ReadonlyArray<SheetRow>
  readonly assumes: TextBlock | undefined
  readonly grown: Grown | undefined
}

/** The type a command is set in. */
export const COMMAND_TYPE: CommandType = {
  sizePx: COMMAND_PX,
  lineHeightPx: COMMAND_LINE,
  colour: CARD_INK.key,
}

/**
 * How a sheet's rows are set: down one column, each side by side or
 * stacked; or in two, each side by side, a long task pushing its command
 * along, with its note under the whole row; or, in `sheet-v2`, in two
 * set the same way, except that a row that can't sit side by side, which
 * `sheet-v1` refuses, stacks as in one. So a plain sheet draws the same in
 * both designs wherever `sheet-v1` draws it.
 */
type ColumnSet = "one" | "two" | "two-stacking"

/**
 * A row set from `y`: side by side when it fits there with room for its
 * badge to open, else, in one column (or `sheet-v2`'s two), stacked; null
 * when neither fits. More
 * room never refuses a row: either way of setting it only gains from width.
 */
function setRow(
  r: Row,
  y: number,
  box: Box,
  reach: number,
  column: ColumnSet,
  label?: string
): Omit<RowDrawing, "opens" | "atMs"> | null {
  // In two columns a row sits side by side by the two-column rules;
  // `sheet-v2`'s stacks only where it can't.
  const side = setRowAs(
    r,
    y,
    box,
    reach,
    column === "two-stacking" ? "two" : column,
    false,
    label
  )
  return (
    side ??
    (column === "two" ? null : setRowAs(r, y, box, reach, column, true, label))
  )
}

/** A row set from `y`, task above command when `stacked`, else beside it. */
function setRowAs(
  r: Row,
  y: number,
  box: Box,
  reach: number,
  column: ColumnSet,
  stacked: boolean,
  label?: string
): Omit<RowDrawing, "opens" | "atMs"> | null {
  const left = box.x + PAD + BADGE_COLUMN
  const right = box.x + box.width - PAD - reach
  const on =
    label === undefined
      ? undefined
      : setText(label, ON, { x: left, y: y + PAD, width: right - left }, 1)
  if (on === null) return null
  const top = on === undefined ? y + PAD : on.box.y + on.box.height
  const commandWidth = monoWidth(r.command, COMMAND_PX)
  // In two columns a task longer than the task column pushes its own
  // command along, since its row can't stack.
  const taskWidth = stacked
    ? right - left
    : column !== "two"
      ? TASK_WIDTH
      : Math.max(TASK_WIDTH, Math.ceil(widthOf(r.task, TASK)) + 1)
  const task = setText(r.task, TASK, { x: left, y: top, width: taskWidth }, 1)
  if (task === null) return null
  const commandX = stacked ? left : left + taskWidth + COLUMN_GAP
  if (commandX + commandWidth > right) return null
  const commandY = stacked
    ? top + task.box.height
    : top + (task.box.height - COMMAND_LINE) / 2
  // In two columns the note runs under the whole row, from the task's edge.
  const noteX = column !== "two" ? commandX : left
  const noteY =
    column !== "two"
      ? commandY + COMMAND_LINE
      : Math.max(commandY + COMMAND_LINE, top + task.box.height)
  // Under the command: its note, then what it does and what it doesn't,
  // each up to two lines; null when one doesn't fit.
  let at = noteY
  const under = (
    text: string,
    style: TextStyle
  ): TextBlock | null | undefined => {
    if (text === "") return undefined
    const b = setText(text, style, { x: noteX, y: at, width: right - noteX }, 2)
    if (b !== null) at = b.box.y + b.box.height
    return b
  }
  const note = under(r.note, NOTE) ?? null
  if (r.note !== "" && note === null) return null
  const does = under(
    r.does === "" ? "" : `${WORDS.pauseCard.does} ${r.does}`,
    DOES
  )
  const doesnt = under(
    r.doesnt === "" ? "" : `${WORDS.pauseCard.doesnt} ${r.doesnt}`,
    DOESNT
  )
  if (does === null || doesnt === null) return null
  const bottom = Math.max(top + task.box.height, at)
  return {
    panel: { x: box.x, y, width: box.width, height: bottom + PAD - y },
    badgeX: box.x + PAD,
    badgeY: top + (TASK.sizePx * TASK.lineHeight - BADGE_PX) / 2,
    badge: r.badge,
    task,
    command: { x: commandX, y: commandY, text: r.command },
    note,
    on,
    does,
    doesnt,
  }
}

type Laid = {
  readonly rows: ReadonlyArray<RowDrawing>
  readonly problems: ReadonlyArray<string>
  /** Whether every column's rows, with the last one's rise, fit its height. */
  readonly fits: boolean
}

/**
 * The rows down `columns`, the first `ceil(n / k)` in the first, each set
 * as `setRow` sets it for one column or two.
 */
function layRows(
  p: CheatSheetParams,
  columns: ReadonlyArray<Box>,
  times: ReadonlyArray<number>,
  opens: ReadonlyArray<boolean>,
  design: CheatSheetDesign,
  numbered: boolean
): Laid {
  const columnSet: ColumnSet =
    columns.length === 1
      ? "one"
      : design === "sheet-v2"
        ? "two-stacking"
        : "two"
  const each = Math.ceil(p.rows.length / columns.length)
  const problems: Array<string> = []
  const rows: Array<RowDrawing> = []
  let fits = true
  columns.forEach((box, c) => {
    let y = box.y
    for (let i = c * each; i < Math.min(p.rows.length, (c + 1) * each); i++) {
      const r = p.rows[i]
      if (r === undefined) continue
      const open = opens[i] ?? false
      const reach =
        open && r.badge !== undefined ? openWidth(r.badge, BADGE_PX) : 0
      const set = setRow(
        r,
        y,
        box,
        reach,
        columnSet,
        numbered ? WORDS.pauseCard.step(i + 1, r.on) : undefined
      )
      if (set === null) {
        problems.push(
          open
            ? `row ${i + 1} doesn't fit while its badge spells itself out`
            : columnSet !== "two"
              ? `row ${i + 1} doesn't fit`
              : `row ${i + 1} doesn't fit: ${p.rows.length} rows take two columns, and its command doesn't fit beside its task in one`
        )
        continue
      }
      rows.push({ ...set, opens: open, atMs: times[i] ?? 0 })
      y = set.panel.y + set.panel.height + ROW_GAP
    }
    // The last row rises into place, so a column needs room for its rise too.
    if (y - ROW_GAP + ITEM.risePx > box.y + box.height) fits = false
  })
  return { rows, problems, fits }
}

/** `box` as two columns, `SHEET_GAP` apart, or null when it is too narrow. */
function twoColumns(box: Box): ReadonlyArray<Box> | null {
  const width = (box.width - SHEET_GAP) / 2
  return width < NARROWEST
    ? null
    : [
        { ...box, width },
        { ...box, x: box.x + width + SHEET_GAP, width },
      ]
}

/**
 * Whether `r` is one of CH1's rows in `g`'s frame: one that draws in the
 * body's one column with room for its badge to spell itself out, and, where
 * the body holds two columns, side by side in one of them too. Where a row
 * is set depends on its column alone, never on the rows around it, so such
 * a row draws at any count.
 */
export function holdsAtEveryCount(
  given: z.input<typeof RowSchema>,
  g: Geometry
): boolean {
  const r = RowSchema.parse(given)
  const body = cardBody(g)
  const reach = r.badge === undefined ? 0 : openWidth(r.badge, BADGE_PX)
  if (setRow(r, body.y, body, reach, "one") === null) return false
  const column = twoColumns(body)?.[0]
  return (
    column === undefined || setRow(r, column.y, column, reach, "two") !== null
  )
}

/** What a sheet gives that only `sheet-v2` draws. */
const pauseParts = (p: CheatSheetParams): ReadonlyArray<string> => {
  const rows = p.rows.flatMap((r, i) =>
    r.on !== undefined || r.does !== "" || r.doesnt !== "" ? [i + 1] : []
  )
  return [
    ...(p.assumes === "" ? [] : ["what the steps assume"]),
    ...(rows.length === 0
      ? []
      : [`a step's device, does or doesn't (row ${rows.join(", ")})`]),
  ]
}

/** What the steps assume set at the top of `body`, and the box left for the rows under it; null when it doesn't fit. */
function assumedIn(
  p: CheatSheetParams,
  body: Box
): { readonly assumes: TextBlock | undefined; readonly box: Box } | null {
  if (p.assumes === "") return { assumes: undefined, box: body }
  const assumes = setText(
    `${WORDS.pauseCard.assumes} ${p.assumes}`,
    NOTE,
    body,
    2
  )
  if (assumes === null) return null
  const top = assumes.box.y + assumes.box.height + ROW_GAP
  return {
    assumes,
    box: { ...body, y: top, height: body.height - (top - body.y) },
  }
}

export function drawCheatSheet(
  p: CheatSheetParams,
  g: Geometry,
  design: CheatSheetDesign
): Parsed<CheatSheetDrawing> {
  const parts = pauseParts(p)
  if (design === "sheet-v1" && parts.length > 0)
    return {
      ok: false,
      problems: [
        `sheet-v1 can't draw ${parts.join(", or ")}: draw the card in sheet-v2`,
      ],
    }
  const heading = cardHeading(p, g)
  if (!heading.ok) return heading
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  const body = cardBody(g)
  const times = itemTimes(p.rows.map((r) => r.atMs))
  const opens = badgesOpening(
    p.rows.map((r) => r.badge),
    times,
    p.badgesSeen
  )
  const words = p.rows.flatMap((r, i) => {
    const w = wordsProblem(
      `row ${i + 1}`,
      [r.task, r.command, r.note, r.does, r.doesnt].join("\n"),
      { what: `row ${i + 1}'s command`, text: r.command }
    )
    return w === null ? [] : [w]
  })
  const assumed =
    p.assumes === "" ? null : plainWordsProblem("what it assumes", p.assumes)
  if (words.length > 0 || assumed !== null)
    return {
      ok: false,
      problems: [...words, ...(assumed === null ? [] : [assumed])],
    }
  // A pause card numbers its steps; a plain sheet, as v1 draws it, doesn't.
  const numbered = design === "sheet-v2" && parts.length > 0
  if (numbered)
    for (const k of GROWTH) {
      const under = assumedIn(p, {
        ...body,
        width: body.width / k,
        height: body.height / k,
      })
      if (under === null) continue
      const grown = layRows(p, [under.box], times, opens, design, numbered)
      if (grown.problems.length > 0 || !grown.fits) continue
      return {
        ok: true,
        value: {
          heading: heading.value,
          stamp: stamp.value,
          rows: grown.rows,
          assumes: under.assumes,
          grown: { k, x: body.x, y: body.y },
        },
      }
    }
  const asLaid = assumedIn(p, body)
  if (asLaid === null)
    return { ok: false, problems: ["what it assumes doesn't fit in two lines"] }
  const { assumes, box } = asLaid
  const one = layRows(p, [box], times, opens, design, numbered)
  const two = twoColumns(box)
  // One column while it holds them; else two, where the body is wide enough.
  const laid =
    one.problems.length > 0 || one.fits || two === null
      ? one
      : layRows(p, two, times, opens, design, numbered)
  const problems = [
    ...laid.problems,
    ...(laid.fits || laid.problems.length > 0
      ? []
      : [`${p.rows.length} rows don't fit`]),
  ]
  return problems.length > 0
    ? { ok: false, problems }
    : {
        ok: true,
        value: {
          heading: heading.value,
          stamp: stamp.value,
          rows: laid.rows,
          assumes,
          grown: undefined,
        },
      }
}

/** The sheet `t` ms into its scene: the rows that have appeared so far. */
export function cheatSheetAt(d: CheatSheetDrawing, t: number): CheatSheetFrame {
  const rows = d.rows.flatMap((r, row) => {
    if (t < r.atMs) return []
    const { opacity, risePx } = appearing(t, r.atMs)
    const badge =
      r.badge === undefined
        ? null
        : badgeAt(
            r.badge,
            r.badgeX,
            r.badgeY + risePx,
            BADGE_PX,
            opacity,
            r.opens ? openness(t - r.atMs) : 0
          )
    const dx = badge === null ? 0 : openReach(badge)
    return [
      {
        row,
        panel: moved(r.panel, 0, risePx),
        opacity,
        badge,
        task: movedBlock(r.task, dx, risePx),
        command: moved(r.command, dx, risePx),
        note: r.note === null ? null : movedBlock(r.note, dx, risePx),
        on: shifted(r.on, dx, risePx),
        does: shifted(r.does, dx, risePx),
        doesnt: shifted(r.doesnt, dx, risePx),
      },
    ]
  })
  return {
    heading: d.heading,
    stamp: d.stamp,
    rows,
    assumes: d.assumes,
    grown: d.grown,
  }
}

/** A `sheet-v2` part moved with its row, or undefined, as it was. */
const shifted = (
  b: TextBlock | undefined,
  dx: number,
  dy: number
): TextBlock | undefined =>
  b === undefined ? undefined : movedBlock(b, dx, dy)

/** `box` where `grown` draws it. */
const grownBox = (box: Box, grown: Grown | undefined): Box =>
  grown === undefined
    ? box
    : {
        x: grown.x + (box.x - grown.x) * grown.k,
        y: grown.y + (box.y - grown.y) * grown.k,
        width: box.width * grown.k,
        height: box.height * grown.k,
      }

/** The boxes the card covers: its heading, its rows' panels and its stamp. */
export const cheatSheetBoxes = (f: CheatSheetFrame): ReadonlyArray<Box> => [
  ...textBoxes(f.heading),
  ...[
    ...(f.assumes === undefined ? [] : [f.assumes.box]),
    ...f.rows.map((r) => r.panel),
  ].map((box) => grownBox(box, f.grown)),
  f.stamp.box,
]
