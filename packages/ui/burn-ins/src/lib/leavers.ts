/**
 * The listeners who leave, shared by the reaction layer's sidebar designs
 * (`./exit-queue`, `./auditorium`): when each leaves (`departuresOf`, one
 * per share the curve loses), what each says as it goes (`wordsOf`: a panel
 * quote near that moment, else the moment measured, else the line being
 * said, never invented), the bubble it says it in (`wordBubble`), and the
 * refusal of a curve that rises (`risesAt`, C2511). Pure.
 */

import { clamp01 } from "./captions/frame"
import type { Panel } from "./journal"
import { barlow, setText, type TextBlock } from "./text"

/** What the sidebar designs read of the reaction's params. */
export type LeaverInput = {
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
export const BUBBLE = "#f4f1ea"
export const BUBBLE_INK = "#14202c"
const SOURCE_INK = "#5b6b7b"
export const LABEL_INK = "#9fb0d0"

const WHO: Readonly<Record<LeaverInput["comments"][number]["by"], string>> = {
  engineer: "a listener · engineer",
  lay: "a listener · no software background",
  measured: "measured",
}

export type Departure = {
  readonly atMs: number
  /** The figure, by its place in the queue. */
  readonly figure: number
}

export const alpha = (hex: string, a: number): string =>
  `${hex}${Math.round(clamp01(a) * 255)
    .toString(16)
    .padStart(2, "0")}`

/** How many are still listening at step `i`. */
export const presentAt = (q: LeaverInput, i: number): number =>
  Math.round(
    clamp01(
      q.retention[Math.min(q.retention.length - 1, Math.max(0, i))] ?? 1
    ) * q.house
  )

/** Every departure: a step where the count falls, one per figure, last in line first. */
export function departuresOf(q: LeaverInput): Array<Departure> {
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
  q: LeaverInput,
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
  const off = (x: LeaverInput["causes"][number]): number =>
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
export const risesAt = (q: LeaverInput): string | null =>
  q.retention.some((r, i) => i > 0 && r > (q.retention[i - 1] ?? r))
    ? "its retention rises: a listener who left never comes back"
    : null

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

export const moved = (b: TextBlock, y: number, a: number): TextBlock => ({
  ...b,
  box: { ...b.box, y },
  style: { ...b.style, colour: alpha(b.style.colour.slice(0, 7), a) },
})
