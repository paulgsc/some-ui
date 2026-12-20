/**
 * The reaction layer (prototype, two-phones-one-home snips): how a simulated
 * audience reacts to the owner's measured delivery, drawn beside the cast in
 * a conversation essay's talk scenes. One kind, three designs, fed by one
 * signal (`@some-ui/video-render`'s `deliverySignal`):
 *
 * - `arena-v1`: a bowl of seats seen from the stage; a seat empties as the
 *   retention falls and fills again as it recovers, always in the same
 *   order, so the same retention shows the same seats.
 * - `stream-v1`: a live-stream frame: a watching count, a share of thumbs
 *   up, and the occasional chat bubble.
 * - `curve-v1`: a retention curve drawn as the video plays, like a creator
 *   dashboard, with a mark at each drop.
 *
 * Every reaction is grounded and says what it is: the retention comes from
 * the signal, never invented; a comment is a focus-group listener's quote or
 * a measured call-out, each labelled with its source; and the audience is
 * labelled as simulated listeners, never as viewers. Comments are sparse:
 * at most one is on screen at a time.
 *
 * It draws in the talk layout's middle column, the board and the stands
 * under it (`./geometry`), which the cast's sidelines leave clear; a scene
 * that shows a picture on the board takes no reaction (the recorder's
 * choice). It draws only panels and text, so the stage's text layer shows it.
 */

import { assertNever } from "@some-ui/intent-kit"
import { z } from "zod"

import {
  auditoriumAt,
  drawAuditorium,
  type AuditoriumDrawing,
} from "./auditorium"
import { drawExitQueue, exitQueueAt, type ExitQueueDrawing } from "./exit-queue"
import type { Box, EmberGeometry, SidelineGeometry } from "./geometry"
import type { Panel, TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, fitLine, setText, widthOf, type TextBlock } from "./text"

export const REACTION_DESIGNS = [
  "arena-v1",
  "stream-v1",
  "curve-v1",
  "exit-queue-v1",
  "auditorium-v1",
] as const
export type ReactionDesign = (typeof REACTION_DESIGNS)[number]

/** Who a comment is from: a focus-group listener, or the measure itself. */
export const COMMENT_SOURCES = ["engineer", "lay", "measured"] as const

const SOURCE_LABEL: Readonly<Record<(typeof COMMENT_SOURCES)[number], string>> =
  {
    engineer: "LISTENER PANEL · ENGINEER",
    lay: "LISTENER PANEL · NO SOFTWARE BACKGROUND",
    measured: "MEASURED IN THE RECORDING",
  }

export const ReactionParamsSchema = z
  .strictObject({
    /** Where this scene starts in the signal, in ms. */
    fromMs: z.number().nonnegative(),
    /** The signal's step, in ms. */
    stepMs: z.number().int().min(50).max(2000),
    /** The share still listening at each step, from the signal's start. */
    retention: z.array(z.number().min(0).max(1)).min(2).max(20000),
    /** How many listeners a full house is: seats, or the stream's count. */
    house: z.number().int().min(20).max(400).default(160),
    comments: z
      .array(
        z.strictObject({
          /** When it appears, in the signal's ms. */
          atMs: z.number().nonnegative(),
          holdMs: z.number().int().min(1500).max(12000).default(4500),
          text: z.string().trim().min(1).max(140),
          by: z.enum(COMMENT_SOURCES),
        })
      )
      .max(40)
      .default([]),
    /**
     * What was measured, and when, in the signal's ms: the moments the voice
     * analysis named, in plain words. The exit queue's bubbles say them.
     */
    causes: z
      .array(
        z.strictObject({
          fromMs: z.number().nonnegative(),
          toMs: z.number().nonnegative(),
          text: z.string().trim().min(1).max(80),
        })
      )
      .max(400)
      .default([]),
    /** What was being said, and when, as the captions show it: a leaver's last words heard. */
    heard: z
      .array(
        z.strictObject({
          fromMs: z.number().nonnegative(),
          toMs: z.number().nonnegative(),
          text: z.string().trim().min(1).max(80),
        })
      )
      .max(2000)
      .default([]),
  })
  .refine(
    (p) =>
      p.comments.every(
        (c, i) =>
          i === 0 ||
          c.atMs >=
            (p.comments[i - 1]?.atMs ?? 0) + (p.comments[i - 1]?.holdMs ?? 0)
      ),
    {
      error: "comments come one at a time: each after the last has gone",
      path: ["comments"],
    }
  )

export type ReactionParams = z.infer<typeof ReactionParamsSchema>

const LABEL_INK = "#9fb7c8"
const WARM = "#f2b45a"
const SEAT_EMPTY = "#26313f"
const BUBBLE = "#f4f1ea"
const BUBBLE_INK = "#14202c"
const DROP = "#e5534b"
const CURVE = "#79b8b1"
const PANEL_GROUND = "#0b1520"
const EDGE = "#344758"

type Comment = {
  readonly atMs: number
  readonly holdMs: number
  readonly by: (typeof COMMENT_SOURCES)[number]
  /** The bubble and its source, as drawn at full size. */
  readonly bubble: Panel
  readonly source: TextBlock
  readonly words: TextBlock
  /** Where it rises from (a seat, a chat row, a mark), for the arena's rise. */
  readonly risePx: number
}

/** The layer drawn once, for `reactionAt` to time. */
export type ReactionDrawing = {
  readonly design: ReactionDesign
  readonly params: ReactionParams
  readonly area: Box
  readonly label: TextBlock
  /** The arena's seats, in the order they empty. */
  readonly seats: ReadonlyArray<Box>
  readonly comments: ReadonlyArray<Comment>
  /** The curve's plot, and the steps where retention dropped. */
  readonly plot: Box
  readonly drops: ReadonlyArray<number>
  /** The exit queue, in its own module (`./exit-queue`). */
  readonly exit: ExitQueueDrawing | null
  /** The auditorium, in its own module (`./auditorium`). */
  readonly hall: AuditoriumDrawing | null
}

export type ReactionFrame = TextFrame

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

/** The retention at `ms` into the signal: its step's, held past the end. */
export const retentionAt = (p: ReactionParams, ms: number): number => {
  const i = Math.floor(ms / p.stepMs)
  const r = p.retention
  return r[Math.min(r.length - 1, Math.max(0, i))] ?? 1
}

/** A stable shuffle: the order seats empty in, the same for the same count. */
function emptyingOrder(n: number): Array<number> {
  const order = Array.from({ length: n }, (_, i) => i)
  let s = 0x2f6b9d
  for (let i = n - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648
    const j = s % (i + 1)
    const a = order[i] ?? i
    order[i] = order[j] ?? j
    order[j] = a
  }
  return order
}

/** The arena's seats: rows of a bowl, the back rows wider and higher. */
function seatsOf(area: Box, house: number, seam: number): Array<Box> {
  const rows = Math.max(4, Math.round(Math.sqrt(house / 2.2)))
  const seats: Array<Box> = []
  const cx = area.x + area.width / 2
  // The middle of a row sags by up to 36 px: the floor leaves room for it.
  const floor = area.y + area.height - 24 - 36 - 8
  const top = area.y + 70
  let left = house
  for (let k = 0; k < rows && left > 0; k++) {
    const f = k / Math.max(1, rows - 1)
    const y = floor - f * (floor - top)
    const halfW = (0.42 + 0.56 * f) * (area.width / 2) - 12
    const sag = 26 * (1 - f) + 10
    const inRow = Math.min(left, Math.round((house / rows) * (0.6 + 0.8 * f)))
    const size = 15 - 5 * f
    for (let s = 0; s < inRow; s++) {
      const u = inRow === 1 ? 0.5 : s / (inRow - 1)
      const x = cx + (u * 2 - 1) * halfW
      const yy = y + sag * (1 - (2 * u - 1) ** 2)
      const y0 = yy - size / 2
      // No seat straddles the seam between the board and the stands.
      const seamed = y0 < seam && y0 + size > seam ? seam + 1 : y0
      seats.push({ x: x - size / 2, y: seamed, width: size, height: size })
    }
    left -= inRow
  }
  return seats
}

const panelOf = (
  box: Box,
  fill: string,
  radiusPx: number,
  edge = "transparent",
  edgePx = 0
): Panel => ({
  box,
  fill,
  edge,
  edgePx,
  radiusPx,
})

/** A comment's bubble, sized to its words, with its source above them. */
function bubbleOf(
  c: ReactionParams["comments"][number],
  at: { readonly x: number; readonly y: number; readonly width: number },
  risePx: number
): Parsed<Comment> {
  const inset = 14
  const source = setText(
    SOURCE_LABEL[c.by],
    { ...barlow(800, 17, "#5b6b7b", 1.2), uppercase: true },
    { x: at.x + inset, y: at.y + inset - 2, width: at.width - 2 * inset },
    1
  )
  const words = setText(
    c.by === "measured" ? c.text : `“${c.text}”`,
    barlow(600, 25, BUBBLE_INK, 1.15),
    { x: at.x + inset, y: at.y + inset + 22, width: at.width - 2 * inset },
    4
  )
  if (source === null || words === null)
    return {
      ok: false,
      problems: [`comment "${c.text.slice(0, 30)}…" doesn't fit its bubble`],
    }
  const height = 22 + words.box.height + 2 * inset
  return {
    ok: true,
    value: {
      atMs: c.atMs,
      holdMs: c.holdMs,
      by: c.by,
      bubble: panelOf(
        { x: at.x, y: at.y, width: at.width, height },
        BUBBLE,
        14
      ),
      source,
      words,
      risePx,
    },
  }
}

/** The steps where the curve drops: each first step under half after being over it. */
function dropsOf(r: ReadonlyArray<number>): Array<number> {
  const out: Array<number> = []
  for (let i = 1; i < r.length; i++)
    if ((r[i] ?? 1) < 0.5 && (r[i - 1] ?? 1) >= 0.5) out.push(i)
  return out
}

export function drawReaction(
  p: ReactionParams,
  g: SidelineGeometry | EmberGeometry,
  design: ReactionDesign
): Parsed<ReactionDrawing> {
  if (g.layout === "ember") {
    if (design === "auditorium-v1") {
      const area = g.regions.sidebar
      const hall = drawAuditorium(p, area)
      if (!hall.ok) return hall
      return {
        ok: true,
        value: {
          design,
          params: p,
          area,
          label: hall.value.label,
          seats: [],
          comments: [],
          plot: area,
          drops: [],
          exit: null,
          hall: hall.value,
        },
      }
    }
    if (design !== "exit-queue-v1")
      return {
        ok: false,
        problems: [`${design} is drawn in talk scenes, not on the Ember stage`],
      }
    const area = g.regions.sidebar
    const exit = drawExitQueue(p, area)
    if (!exit.ok) return exit
    return {
      ok: true,
      value: {
        design,
        params: p,
        area,
        label: exit.value.label,
        seats: [],
        comments: [],
        plot: area,
        drops: [],
        exit: exit.value,
        hall: null,
      },
    }
  }
  if (g.layout !== "sideline-talk")
    return {
      ok: false,
      problems: [`it is drawn in talk scenes, not ${g.layout}`],
    }
  if (design === "exit-queue-v1" || design === "auditorium-v1")
    return {
      ok: false,
      problems: [`${design} is drawn on the Ember stage`],
    }
  const board = g.regions.board
  const stands = g.regions.stands
  const area: Box = {
    x: board.x + 8,
    y: board.y + 8,
    width: board.width - 16,
    height: stands.y + stands.height - board.y - 16,
  }
  const labelText =
    design === "stream-v1"
      ? "SIMULATED STREAM · it follows the delivery measured in the recording"
      : design === "curve-v1"
        ? "RETENTION OF SIMULATED LISTENERS · from the delivery measured in the recording"
        : "SIMULATED LISTENERS · seats follow the delivery measured in the recording"
  const label = fitLine(
    labelText,
    { ...barlow(800, 20, LABEL_INK, 1.2), uppercase: true },
    { x: area.x, y: area.y, width: area.width },
    14
  )
  if (label === null) return { ok: false, problems: ["its label doesn't fit"] }
  // The curve's plot in the stands, clear of the seam with the board.
  const plot: Box = {
    x: area.x + 6,
    y: stands.y + 18,
    width: area.width - 12,
    height: stands.height - 44,
  }
  const seats = design === "arena-v1" ? seatsOf(area, p.house, stands.y) : []
  const order = emptyingOrder(seats.length)
  const ordered = order.flatMap((i) => seats.slice(i, i + 1))
  const comments: Array<Comment> = []
  const problems: Array<string> = []
  for (const c of p.comments) {
    const width = design === "stream-v1" ? area.width - 24 : area.width - 120
    const at =
      design === "stream-v1"
        ? { x: area.x + 12, y: stands.y + 34, width }
        : // Under the percentage, clear of it, and above the seam.
          { x: area.x + 60, y: area.y + 120, width }
    const b = bubbleOf(c, at, 24)
    if (b.ok) comments.push(b.value)
    else problems.push(...b.problems)
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    value: {
      design,
      params: p,
      area,
      label,
      seats: ordered,
      comments,
      plot,
      drops: design === "curve-v1" ? dropsOf(p.retention) : [],
      exit: null,
      hall: null,
    },
  }
}

/** `hex` at `alpha`, as `#rrggbbaa`. */
const alpha = (hex: string, a: number): string =>
  `${hex}${Math.round(clamp01(a) * 255)
    .toString(16)
    .padStart(2, "0")}`

const moved = (b: TextBlock, dy: number, a: number): TextBlock => ({
  ...b,
  box: { ...b.box, y: b.box.y + dy },
  style: { ...b.style, colour: alpha(b.style.colour.slice(0, 7), a) },
})

/** The comment on screen at `ms` in the signal, faded in and out over 400 ms. */
function commentAt(
  d: ReactionDrawing,
  ms: number
): { readonly panels: Array<Panel>; readonly blocks: Array<TextBlock> } {
  const c = d.comments.find((x) => ms >= x.atMs && ms < x.atMs + x.holdMs)
  if (c === undefined) return { panels: [], blocks: [] }
  const into = ms - c.atMs
  const left = c.atMs + c.holdMs - ms
  const a = clamp01(Math.min(into, left) / 400)
  const rise = c.risePx * (1 - clamp01(into / 600))
  const box = { ...c.bubble.box, y: c.bubble.box.y + rise }
  return {
    panels: [{ ...c.bubble, box, fill: alpha(BUBBLE, a * 0.96) }],
    blocks: [moved(c.source, rise, a), moved(c.words, rise, a)],
  }
}

const textRow = (
  text: string,
  size: number,
  colour: string,
  x: number,
  y: number,
  weight: 600 | 800 = 800
): TextBlock => {
  const style = barlow(weight, size, colour, 1.1)
  return {
    box: {
      x,
      y,
      width: Math.ceil(widthOf(text, style)) + 2,
      height: size * 1.1,
    },
    rows: [text],
    style,
  }
}

function arenaAt(d: ReactionDrawing, ms: number, r: number): ReactionFrame {
  const filled = Math.round(r * d.seats.length)
  const panels = d.seats.map((s, i) =>
    panelOf(s, i < filled ? WARM : SEAT_EMPTY, s.width / 2)
  )
  const pct = textRow(
    `${Math.round(r * 100)}% still listening`,
    30,
    "#ffffff",
    d.area.x,
    d.area.y + 28
  )
  const c = commentAt(d, ms)
  return {
    panels: [...panels, ...c.panels],
    blocks: [d.label, pct, ...c.blocks],
  }
}

function streamAt(d: ReactionDrawing, ms: number, r: number): ReactionFrame {
  const a = d.area
  const watching = Math.round(r * d.params.house)
  const live = panelOf(
    { x: a.x, y: a.y + 34, width: 128, height: 40 },
    "#c62828",
    8
  )
  const liveText = textRow("● LIVE", 26, "#ffffff", a.x + 14, a.y + 39)
  const count = textRow(
    `${watching} watching`,
    30,
    "#ffffff",
    a.x + 144,
    a.y + 38
  )
  // Thumbs: the share up is the retention; down is the rest.
  const bar: Box = { x: a.x, y: a.y + 92, width: a.width, height: 18 }
  const upW = Math.round(bar.width * r)
  const up = panelOf({ ...bar, width: Math.max(2, upW) }, "#3ddc84", 9)
  const down = panelOf(
    { ...bar, x: bar.x + upW, width: Math.max(2, bar.width - upW) },
    DROP,
    9
  )
  const upText = textRow(
    `▲ ${Math.round(r * 100)}%`,
    24,
    "#3ddc84",
    a.x,
    a.y + 116
  )
  const downLabel = `▼ ${100 - Math.round(r * 100)}%`
  const downStyle = barlow(800, 24, DROP, 1.1)
  const downText = textRow(
    downLabel,
    24,
    DROP,
    a.x + a.width - Math.ceil(widthOf(downLabel, downStyle)) - 2,
    a.y + 116
  )
  const chatTop = a.y + a.height - 196 + 8
  const chat = panelOf(
    { x: a.x, y: chatTop, width: a.width, height: a.y + a.height - chatTop },
    PANEL_GROUND,
    12,
    EDGE,
    2
  )
  const chatHead = textRow("CHAT", 20, LABEL_INK, a.x + 14, chatTop + 6)
  const c = commentAt(d, ms)
  return {
    panels: [live, up, down, chat, ...c.panels],
    blocks: [d.label, liveText, count, upText, downText, chatHead, ...c.blocks],
  }
}

function curveAt(d: ReactionDrawing, ms: number, r: number): ReactionFrame {
  const p = d.params
  const plot = d.plot
  const steps = p.retention.length
  const now = Math.min(steps - 1, Math.floor(ms / p.stepMs))
  const barW = plot.width / steps
  const panels: Array<Panel> = [
    panelOf(
      {
        x: plot.x - 6,
        y: plot.y - 10,
        width: plot.width + 12,
        height: plot.height + 20,
      },
      PANEL_GROUND,
      10,
      EDGE,
      2
    ),
  ]
  for (let i = 0; i <= now; i++) {
    const v = p.retention[i] ?? 1
    const h = Math.max(1, v * plot.height)
    panels.push(
      panelOf(
        {
          x: plot.x + i * barW,
          y: plot.y + plot.height - h,
          width: Math.max(1, barW + 0.5),
          height: h,
        },
        alpha(CURVE, 0.85),
        0
      )
    )
  }
  for (const i of d.drops)
    if (i <= now) {
      const v = p.retention[i] ?? 0
      panels.push(
        panelOf(
          {
            x: plot.x + i * barW - 7,
            y: plot.y + plot.height - v * plot.height - 7,
            width: 14,
            height: 14,
          },
          DROP,
          7
        )
      )
    }
  const half = panelOf(
    { x: plot.x, y: plot.y + plot.height / 2, width: plot.width, height: 1 },
    alpha("#ffffff", 0.25),
    0
  )
  const pct = textRow(
    `${Math.round(r * 100)}%`,
    54,
    "#ffffff",
    d.area.x,
    d.area.y + 28
  )
  const sub = textRow(
    "still listening",
    24,
    LABEL_INK,
    d.area.x + 6,
    d.area.y + 88,
    600
  )
  const c = commentAt(d, ms)
  return {
    panels: [...panels, half, ...c.panels],
    blocks: [d.label, pct, sub, ...c.blocks],
  }
}

/** What the layer shows `t` ms into its scene. */
export function reactionAt(d: ReactionDrawing, t: number): ReactionFrame {
  const ms = d.params.fromMs + t
  const r = retentionAt(d.params, ms)
  switch (d.design) {
    case "arena-v1": {
      return arenaAt(d, ms, r)
    }
    case "stream-v1": {
      return streamAt(d, ms, r)
    }
    case "curve-v1": {
      return curveAt(d, ms, r)
    }
    case "auditorium-v1": {
      return d.hall === null
        ? { panels: [], blocks: [] }
        : auditoriumAt(d.hall, ms)
    }
    case "exit-queue-v1": {
      return d.exit === null
        ? { panels: [], blocks: [] }
        : exitQueueAt(d.exit, ms)
    }
    default: {
      return assertNever(d.design)
    }
  }
}

/** The layer claims its whole area: the board and the stands, or the sidebar. */
export const reactionBoxes = (d: ReactionDrawing): ReadonlyArray<Box> => [
  d.area,
]
