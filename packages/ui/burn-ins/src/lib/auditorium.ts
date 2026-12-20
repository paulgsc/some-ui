/**
 * The reaction layer's `auditorium-v1` (the owner, 2026-12-20, after snip
 * D): a mini auditorium in the sidebar over the Ember stage, many seats and
 * many people. Each time the listener model (`@some-ui/video-render`'s
 * `listenerCurve`, C2511) loses one person's share, that person stands,
 * files down the aisle to the exit and is gone, leaving an empty seat; a
 * chat bubble rises from the seat as they go, floats up and fades before
 * the top edge. The model is absorbing, so a seat once empty stays empty:
 * the count only ever falls, as Ember's "Still listening" does, being the
 * same quantity.
 *
 * Every leaver sends a bubble. Its words are grounded as the exit queue's
 * are (`./exit-queue`'s `wordsOf`); a leaver within `BUBBLE_EVERY_MS` of the
 * last worded bubble sends a small "…" bubble instead, so the crowd talks
 * without a ticker of text. Seats empty in a fixed scattered order, so the
 * same curve always empties the same seats.
 */

import {
  alpha,
  BODY,
  BUBBLE,
  BUBBLE_EVERY_MS,
  BUBBLE_INK,
  clamp01,
  departuresOf,
  FADE_SHARE,
  HEAD,
  LABEL_INK,
  moved,
  RISE_MS,
  SOURCE_INK,
  wordsOf,
  type Departure,
  type ExitQueueInput,
} from "./exit-queue"
import type { Box } from "./geometry"
import type { Panel, TextFrame } from "./journal"
import type { Parsed } from "./parsed"
import { barlow, setText, type TextBlock } from "./text"

const SEAT_EMPTY = "#2b3656"
const LEAVE_MS = 1600
const DOTS_W = 44
const DOTS_H = 24

type Seat = { readonly box: Box; readonly row: number }

type AuditoriumBubble = {
  readonly atMs: number
  readonly seat: Box
  readonly panel: Panel
  readonly blocks: ReadonlyArray<TextBlock>
}

export type AuditoriumDrawing = {
  readonly input: ExitQueueInput
  readonly area: Box
  readonly label: TextBlock
  /** The seats, in the order they empty: the k-th departure leaves seat k. */
  readonly seats: ReadonlyArray<Seat>
  readonly aisle: number
  readonly exit: { readonly x: number; readonly y: number }
  readonly departures: ReadonlyArray<Departure>
  readonly bubbles: ReadonlyArray<AuditoriumBubble>
}

/** A stable shuffle of `n`: which seat empties k-th. */
function order(n: number): Array<number> {
  const o = Array.from({ length: n }, (_, i) => i)
  let s = 0x5eed1
  for (let i = n - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648
    const j = s % (i + 1)
    const a = o[i] ?? i
    o[i] = o[j] ?? j
    o[j] = a
  }
  return o
}

/** The auditorium's raked rows in `box`: front rows low and narrow, back rows high and wide. */
function seatsIn(box: Box, house: number, aisleW: number): Array<Seat> {
  const pitch = 13
  // Rows average 89% of the hall's width (front 78%, back 100%).
  const rows = Math.ceil(
    house / Math.floor((0.89 * (box.width - aisleW)) / pitch)
  )
  const out: Array<Seat> = []
  let left = house
  for (let r = 0; left > 0 && r < rows + 3; r++) {
    const f = rows === 1 ? 1 : Math.min(1, r / (rows - 1))
    const width = (box.width - aisleW) * (0.78 + 0.22 * f)
    const n = Math.min(left, Math.floor(width / pitch))
    const y = box.y + box.height - 14 - r * pitch
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1)
      const x =
        box.x + (box.width - aisleW - width) / 2 + u * (width - pitch) + 1
      // rows bow toward the stage, like seats around it
      const bow = 5 * (1 - (2 * u - 1) ** 2)
      out.push({ box: { x, y: y + bow, width: 10, height: 11 }, row: r })
    }
    left -= n
  }
  return out
}

export function drawAuditorium(
  q: ExitQueueInput,
  area: Box
): Parsed<AuditoriumDrawing> {
  const label = setText(
    "SIMULATED LISTENERS · a model of the voice, not a measurement of people",
    barlow(600, 15, LABEL_INK, 1.2),
    { x: area.x, y: area.y + area.height - 38, width: area.width },
    2
  )
  if (label === null) return { ok: false, problems: ["its label doesn't fit"] }
  // Absorbing (C2511): a seat once empty stays empty, so the curve never rises.
  if (q.retention.some((r, i) => i > 0 && r > (q.retention[i - 1] ?? r)))
    return {
      ok: false,
      problems: ["its retention rises: a listener who left never comes back"],
    }
  const aisleW = 22
  const hall: Box = {
    x: area.x,
    y: area.y + area.height * 0.5,
    width: area.width,
    height: label.box.y - 10 - (area.y + area.height * 0.5),
  }
  const placed = seatsIn(hall, q.house, aisleW)
  if (placed.length < q.house || placed.some((s) => s.box.y < hall.y))
    return {
      ok: false,
      problems: [`a house of ${q.house} doesn't fit the sidebar`],
    }
  const seats = order(placed.length).flatMap((i) => placed.slice(i, i + 1))
  const departures = departuresOf(q)
  const used = new Set<number>()
  const usedCauses = new Set<number>()
  const bubbles: Array<AuditoriumBubble> = []
  let lastWords = Number.NEGATIVE_INFINITY
  const problems: Array<string> = []
  for (const d of departures) {
    // The k-th to leave is the k-th seat in the emptying order.
    const seat = seats[q.house - 1 - d.figure]
    if (seat === undefined) continue
    if (d.atMs - lastWords < BUBBLE_EVERY_MS) {
      bubbles.push({
        atMs: d.atMs,
        seat: seat.box,
        panel: {
          box: { x: 0, y: 0, width: DOTS_W, height: DOTS_H },
          fill: BUBBLE,
          edge: "transparent",
          edgePx: 0,
          radiusPx: 12,
        },
        blocks: [
          {
            box: { x: 12, y: -3, width: DOTS_W - 20, height: DOTS_H },
            rows: ["…"],
            style: barlow(800, 20, BUBBLE_INK, 1),
          },
        ],
      })
      continue
    }
    lastWords = d.atMs
    const w = wordsOf(q, d, used, usedCauses)
    const inset = 10
    const width = area.width - 8
    const source = setText(
      w.by,
      barlow(600, 14, SOURCE_INK, 1.2),
      { x: 0, y: 0, width: width - 2 * inset },
      1
    )
    const words = setText(
      w.text,
      barlow(600, 19, BUBBLE_INK, 1.15),
      { x: 0, y: 0, width: width - 2 * inset },
      4
    )
    if (source === null || words === null) {
      problems.push(`the bubble "${w.text.slice(0, 30)}…" doesn't fit`)
      continue
    }
    const height = inset * 2 + source.box.height + 2 + words.box.height
    bubbles.push({
      atMs: d.atMs,
      seat: seat.box,
      panel: {
        box: { x: 0, y: 0, width, height },
        fill: BUBBLE,
        edge: "transparent",
        edgePx: 0,
        radiusPx: 12,
      },
      blocks: [
        { ...source, box: { ...source.box, x: inset, y: inset } },
        {
          ...words,
          box: { ...words.box, x: inset, y: inset + source.box.height + 2 },
        },
      ],
    })
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    value: {
      input: q,
      area,
      label,
      seats,
      aisle: area.x + area.width - aisleW / 2,
      exit: { x: area.x + area.width - aisleW / 2, y: label.box.y - 6 },
      departures,
      bubbles,
    },
  }
}

/** A person in a seat: a head over shoulders, `a` opaque, at `x`, `y`. */
const person = (x: number, y: number, a: number): Array<Panel> => [
  {
    box: { x: x + 2, y, width: 6, height: 6 },
    fill: alpha(HEAD, a),
    edge: "transparent",
    edgePx: 0,
    radiusPx: 3,
  },
  {
    box: { x, y: y + 6, width: 10, height: 5 },
    fill: alpha(BODY, a),
    edge: "transparent",
    edgePx: 0,
    radiusPx: 2.5,
  },
]

/** What the auditorium shows `ms` into the signal. */
export function auditoriumAt(d: AuditoriumDrawing, ms: number): TextFrame {
  const q = d.input
  const gone = d.departures.filter((x) => x.atMs <= ms).length
  const panels: Array<Panel> = []
  const blocks: Array<TextBlock> = [d.label]
  for (const [k, s] of d.seats.entries()) {
    panels.push({
      box: { ...s.box, y: s.box.y + 6, height: 5 },
      fill: SEAT_EMPTY,
      edge: "transparent",
      edgePx: 0,
      radiusPx: 2,
    })
    if (k >= gone) panels.push(...person(s.box.x, s.box.y, 0.95))
  }
  // Those leaving now: along their row to the aisle, then down it to the exit.
  for (const [k, dep] of d.departures.entries()) {
    const into = ms - dep.atMs
    if (into < 0 || into >= LEAVE_MS) continue
    const s = d.seats[k]
    if (s === undefined) continue
    const u = into / LEAVE_MS
    const toAisle = Math.abs(d.aisle - s.box.x)
    const down = Math.max(0, d.exit.y - s.box.y)
    const along = (toAisle + down) * u
    const x =
      along < toAisle
        ? s.box.x + Math.sign(d.aisle - s.box.x) * along
        : d.aisle - 5
    const y = along < toAisle ? s.box.y : s.box.y + (along - toAisle)
    panels.push(...person(x, y, 0.95 * (1 - u * u)))
  }
  const top = d.area.y
  for (const b of d.bubbles) {
    const into = ms - b.atMs
    if (into < 0 || into >= RISE_MS) continue
    const h = b.panel.box.height
    const startY = b.seat.y - h - 4
    const y = startY - (startY - top) * (into / RISE_MS)
    const fade = clamp01((y - top) / ((startY - top) * FADE_SHARE))
    const a = clamp01(into / 250) * fade
    if (a <= 0.01) continue
    // A worded bubble spans the sidebar; a "…" floats from its seat.
    const x =
      b.panel.box.width < 100
        ? Math.min(b.seat.x, d.area.x + d.area.width - b.panel.box.width)
        : d.area.x + 4
    panels.push({
      ...b.panel,
      box: { ...b.panel.box, x, y },
      fill: alpha(BUBBLE, 0.95 * a),
    })
    for (const t of b.blocks) {
      const placed = { ...t, box: { ...t.box, x: x + t.box.x } }
      blocks.push(moved(placed, y + t.box.y, a))
    }
  }
  void q
  return { panels, blocks }
}
