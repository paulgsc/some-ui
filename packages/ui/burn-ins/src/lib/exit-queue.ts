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
import type { Parsed } from "./parsed"
import { barlow, setText, type TextBlock } from "./text"

/** What the exit queue reads of the reaction's params. */
export type ExitQueueInput = {
  readonly stepMs: number
  readonly retention: ReadonlyArray<number>
  readonly house: number
  readonly comments: ReadonlyArray<{
    readonly atMs: number
    readonly text: string
    readonly by: "engineer" | "lay" | "measured"
  }>
  readonly causes: ReadonlyArray<{
    readonly fromMs: number
    readonly toMs: number
    readonly text: string
  }>
  readonly heard: ReadonlyArray<{
    readonly fromMs: number
    readonly toMs: number
    readonly text: string
  }>
}

const PER_ROW = 6
const FIGURE = { width: 30, height: 42, gapX: 14, gapY: 14 } as const
/** How long a figure takes to file out, and a bubble to rise to the top. */
const LEAVE_MS = 900
export const RISE_MS = 4200
/** The share of the rise, from the top, over which a bubble fades out. */
export const FADE_SHARE = 0.35
/** Departures closer than this share one bubble: the crowd talks, never a ticker. */
export const BUBBLE_EVERY_MS = 1400
/** How far before a departure a panel quote may still be its words. */
const QUOTE_REACH_MS = 6000

/** What the sidebar says it shows. */
export const SIMULATED =
  "SIMULATED LISTENERS · a model of the voice, not a measurement of people"

export const HEAD = "#f2b45a"
export const BODY = "#c98a3c"
const GONE = "#2a3550"
export const BUBBLE = "#f4f1ea"
export const BUBBLE_INK = "#14202c"
export const SOURCE_INK = "#5b6b7b"
export const LABEL_INK = "#9fb0d0"

const WHO: Readonly<Record<ExitQueueInput["comments"][number]["by"], string>> =
  {
    engineer: "a listener · engineer",
    lay: "a listener · no software background",
    measured: "measured",
  }

export type Departure = {
  readonly atMs: number
  /** The figure, by its place in the queue. */
  readonly figure: number
}

type Bubble = {
  readonly atMs: number
  readonly from: Box
  readonly panel: Panel
  readonly source: TextBlock
  readonly words: TextBlock
}

export type ExitQueueDrawing = {
  readonly input: ExitQueueInput
  readonly area: Box
  readonly figures: ReadonlyArray<Box>
  readonly label: TextBlock
  readonly departures: ReadonlyArray<Departure>
  readonly bubbles: ReadonlyArray<Bubble>
}

export const alpha = (hex: string, a: number): string =>
  `${hex}${Math.round(clamp01(a) * 255)
    .toString(16)
    .padStart(2, "0")}`

/** How many are still in the queue at step `i`. */
const presentAt = (q: ExitQueueInput, i: number): number =>
  Math.round(
    clamp01(
      q.retention[Math.min(q.retention.length - 1, Math.max(0, i))] ?? 1
    ) * q.house
  )

/** Every departure: a step where the count falls, one per figure, last in line first. */
export function departuresOf(q: ExitQueueInput): Array<Departure> {
  const out: Array<Departure> = []
  for (let i = 1; i < q.retention.length; i++) {
    const before = presentAt(q, i - 1)
    const now = presentAt(q, i)
    for (let k = 0; k < before - now; k++)
      out.push({
        atMs: i * q.stepMs + (k * q.stepMs) / (before - now),
        figure: before - 1 - k,
      })
  }
  return out
}

/** A departure's words: a panel quote near it, unused, or what was measured, or the share left. */
export function wordsOf(
  q: ExitQueueInput,
  d: Departure,
  used: Set<number>,
  usedCauses: Set<number>
): { readonly text: string; readonly by: string } {
  const quote = q.comments.findIndex(
    (c, i) =>
      !used.has(i) &&
      c.by !== "measured" &&
      c.atMs <= d.atMs &&
      d.atMs - c.atMs <= QUOTE_REACH_MS
  )
  const c = q.comments[quote]
  if (c !== undefined) {
    used.add(quote)
    return { text: `“${c.text}”`, by: WHO[c.by] }
  }
  // Each measured moment speaks once, for the first figure that leaves over
  // it: the one nearest the departure, the latest to start on a tie.
  const off = (x: ExitQueueInput["causes"][number]): number =>
    Math.abs(d.atMs - Math.min(Math.max(d.atMs, x.fromMs), x.toMs))
  let k = -1
  for (const [i, x] of q.causes.entries()) {
    if (usedCauses.has(i) || d.atMs < x.fromMs - 500 || d.atMs > x.toMs + 1500)
      continue
    const best = q.causes[k]
    if (
      best === undefined ||
      off(x) < off(best) ||
      (off(x) === off(best) && x.fromMs > best.fromMs)
    )
      k = i
  }
  const cause = q.causes[k]
  if (cause !== undefined) usedCauses.add(k)
  if (cause !== undefined) return { text: cause.text, by: WHO.measured }
  // Else the words being said as it left, as the captions showed them.
  const line = [...q.heard].reverse().find((x) => x.fromMs <= d.atMs)
  return line === undefined
    ? { text: "Left.", by: "a listener, leaving" }
    : { text: `Left at “${line.text}”`, by: "a listener, leaving" }
}

/** Why `q`'s curve can't be drawn, or null: absorbing (C2511), it never rises. */
export const risesAt = (q: ExitQueueInput): string | null =>
  q.retention.some((r, i) => i > 0 && r > (q.retention[i - 1] ?? r))
    ? "its retention rises: a listener who left never comes back"
    : null

export function drawExitQueue(
  q: ExitQueueInput,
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

/**
 * A worded bubble `width` wide at `x`, its top at 0: who speaks over what
 * they say, or null when the words don't fit in four lines.
 */
export function wordBubble(
  w: { readonly text: string; readonly by: string },
  x: number,
  width: number
): {
  readonly panel: Panel
  readonly source: TextBlock
  readonly words: TextBlock
} | null {
  const inset = 10
  const at = { x: x + inset, y: 0, width: width - 2 * inset }
  const source = setText(w.by, barlow(600, 14, SOURCE_INK, 1.2), at, 1)
  const words = setText(w.text, barlow(600, 19, BUBBLE_INK, 1.15), at, 4)
  if (source === null || words === null) return null
  return {
    panel: {
      box: {
        x,
        y: 0,
        width,
        height: inset * 2 + source.box.height + 2 + words.box.height,
      },
      fill: BUBBLE,
      edge: "transparent",
      edgePx: 0,
      radiusPx: 12,
    },
    source: { ...source, box: { ...source.box, y: inset } },
    words: {
      ...words,
      box: { ...words.box, y: inset + source.box.height + 2 },
    },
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

export const moved = (b: TextBlock, y: number, a: number): TextBlock => ({
  ...b,
  box: { ...b.box, y },
  style: { ...b.style, colour: alpha(b.style.colour.slice(0, 7), a) },
})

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
