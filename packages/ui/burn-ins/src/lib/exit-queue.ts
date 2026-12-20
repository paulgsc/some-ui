/**
 * The reaction layer's `exit-queue-v1` (the owner, 2026-12-20): the crowd
 * speaks as it leaves. A short queue of simulated listeners stands at the
 * foot of a sidebar over the Ember stage. Each time the retention curve
 * loses one listener's share, one figure files out, always in the same
 * order, and a chat bubble rises from where it stood, floats to the top of
 * the sidebar, and fades to nothing before the edge. The curve only falls
 * (C2511): a figure that leaves never comes back, and a rising curve is
 * refused.
 *
 * A bubble's words are grounded, never invented: a listener panel's quote
 * placed near that moment (each used once), or else what was measured then
 * (the moment the voice analysis named), or else the line being said. It is
 * subtle by design: small, at the edge, for an eye that wanders to it.
 *
 * Pure: `drawExitQueue` lays the queue out once and works out every
 * departure from the params; `exitQueueAt` gives the frame at a moment.
 */

import { clamp01 } from "./captions/frame"
import type { Box } from "./geometry"
import type { Panel, TextFrame } from "./journal"
import {
  alpha,
  BODY,
  BUBBLE,
  BUBBLE_EVERY_MS,
  departuresOf,
  FADE_SHARE,
  HEAD,
  LABEL_INK,
  moved,
  presentAt,
  RISE_MS,
  risesAt,
  SIMULATED,
  wordBubble,
  wordsOf,
  type Departure,
  type LeaverInput,
} from "./leavers"
import type { Parsed } from "./parsed"
import { barlow, setText, type TextBlock } from "./text"

const PER_ROW = 6
const FIGURE = { width: 30, height: 42, gapX: 14, gapY: 14 } as const
/** How long a figure takes to file out, and a bubble to rise to the top. */
/** How long a figure takes to file out. */
const LEAVE_MS = 900
const GONE = "#2a3550"

type Bubble = {
  readonly atMs: number
  readonly from: Box
  readonly panel: Panel
  readonly source: TextBlock
  readonly words: TextBlock
}

export type ExitQueueDrawing = {
  readonly input: LeaverInput
  readonly area: Box
  readonly figures: ReadonlyArray<Box>
  readonly label: TextBlock
  readonly departures: ReadonlyArray<Departure>
  readonly bubbles: ReadonlyArray<Bubble>
}

export function drawExitQueue(
  q: LeaverInput,
  area: Box
): Parsed<ExitQueueDrawing> {
  const rises = risesAt(q)
  if (rises !== null) return { ok: false, problems: [rises] }
  const rows = Math.ceil(q.house / PER_ROW)
  const qw = PER_ROW * FIGURE.width + (PER_ROW - 1) * FIGURE.gapX
  const label = setText(
    SIMULATED,
    { ...barlow(600, 15, LABEL_INK, 1.2), uppercase: false },
    { x: area.x, y: area.y + area.height - 38, width: area.width },
    2
  )
  if (label === null) return { ok: false, problems: ["its label doesn't fit"] }
  const qTop = label.box.y - 12 - rows * (FIGURE.height + FIGURE.gapY)
  if (qTop < area.y + 200)
    return {
      ok: false,
      problems: [`a house of ${q.house} doesn't fit the sidebar`],
    }
  const x0 = area.x + (area.width - qw) / 2
  // Front of the queue at the bottom left; the last in line, top right, leaves first.
  const figures = Array.from({ length: q.house }, (_, i): Box => {
    const r = Math.floor(i / PER_ROW)
    const c = i % PER_ROW
    return {
      x: x0 + c * (FIGURE.width + FIGURE.gapX),
      y: qTop + (rows - 1 - r) * (FIGURE.height + FIGURE.gapY),
      width: FIGURE.width,
      height: FIGURE.height,
    }
  })
  const used = new Set<number>()
  const usedCauses = new Set<number>()
  const bubbles: Array<Bubble> = []
  let last = Number.NEGATIVE_INFINITY
  const problems: Array<string> = []
  const departures = departuresOf(q)
  for (const d of departures) {
    if (d.atMs - last < BUBBLE_EVERY_MS) continue
    last = d.atMs
    const from = figures[d.figure]
    if (from === undefined) continue
    const w = wordsOf(q, d, used, usedCauses)
    const b = wordBubble(w, area.x + 4, area.width - 8)
    if (b === null) {
      problems.push(`the bubble "${w.text.slice(0, 30)}…" doesn't fit`)
      continue
    }
    bubbles.push({ atMs: d.atMs, from, ...b })
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    value: { input: q, area, figures, label, departures, bubbles },
  }
}

/** A figure: a head and a body, at `a` opacity, shifted `dx` along its way out. */
function figureAt(
  f: Box,
  colour: { head: string; body: string },
  a: number,
  dx: number
): Array<Panel> {
  const head = 14
  return [
    {
      box: {
        x: f.x + dx + (f.width - head) / 2,
        y: f.y,
        width: head,
        height: head,
      },
      fill: alpha(colour.head, a),
      edge: "transparent",
      edgePx: 0,
      radiusPx: head / 2,
    },
    {
      box: {
        x: f.x + dx + 2,
        y: f.y + head + 3,
        width: f.width - 4,
        height: f.height - head - 3,
      },
      fill: alpha(colour.body, a),
      edge: "transparent",
      edgePx: 0,
      radiusPx: 9,
    },
  ]
}

/** What the queue shows `ms` into the signal. */
export function exitQueueAt(d: ExitQueueDrawing, ms: number): TextFrame {
  // Each figure stands until its own departure, staggered across its step.
  const gone = new Set(
    d.departures.filter((x) => x.atMs <= ms).map((x) => x.figure)
  )
  const start = presentAt(d.input, 0)
  const panels: Array<Panel> = []
  const blocks: Array<TextBlock> = [d.label]
  for (const [k, f] of d.figures.entries()) {
    // A figure gone a while ago is a faint place in the line; one leaving walks right and fades.
    if (k < start && !gone.has(k)) {
      panels.push(...figureAt(f, { head: HEAD, body: BODY }, 0.95, 0))
      continue
    }
    panels.push(...figureAt(f, { head: GONE, body: GONE }, 0.6, 0))
    const left = [...d.departures]
      .reverse()
      .find((x) => x.figure === k && x.atMs <= ms)
    if (left !== undefined && ms - left.atMs < LEAVE_MS) {
      const u = (ms - left.atMs) / LEAVE_MS
      const room = d.area.x + d.area.width - (f.x + f.width)
      panels.push(
        ...figureAt(f, { head: HEAD, body: BODY }, 0.95 * (1 - u), room * u)
      )
    }
  }
  const top = d.area.y
  for (const b of d.bubbles) {
    const into = ms - b.atMs
    if (into < 0 || into >= RISE_MS) continue
    const startY = b.from.y - b.panel.box.height - 6
    const y = startY - (startY - top) * (into / RISE_MS)
    // Fully there once it has popped up, then fading over the last stretch to the top edge.
    const pop = clamp01(into / 250)
    const fade = clamp01((y - top) / ((startY - top) * FADE_SHARE))
    const a = pop * fade
    if (a <= 0.01) continue
    panels.push({
      ...b.panel,
      box: { ...b.panel.box, y },
      fill: alpha(BUBBLE, 0.95 * a),
    })
    blocks.push(
      moved(b.source, y + b.source.box.y, a),
      moved(b.words, y + b.words.box.y, a)
    )
  }
  return { panels, blocks }
}
