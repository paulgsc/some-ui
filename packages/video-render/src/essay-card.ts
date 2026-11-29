/**
 * The card an essay's scene is drawn in (template A, `apps/www`'s
 * `web-surface/call/essay-parts.tsx`'s `Call`), as the essays' fit models
 * set text in it: the Rust Rounds essay's (`./essay-fit`, EF1) and the
 * interview essay's (`./interview-essay-fit`, EF2). In CSS px at the
 * 1920×1080 frame the recorder draws, with `./frame-text`'s allowance that
 * errs toward too long.
 */

import { lineOf, linesOf, px } from "./frame-text"
import type { Part, Run } from "./frame-text"

/**
 * The card a scene's content is drawn in, inside the frame's captioned body
 * (`CALL_BODY`, 1825 × 573): beside the bubbles' 16% column and its gap,
 * within the card's border and padding.
 */
export const CARD = { width: 1416, height: 514 } as const

/** `leading-tight` and `leading-snug`, each with room as `LINE` has. */
const TIGHT = 1.3
export const SNUG = 1.42

/**
 * `text` split into its plain runs and its `code` spans, as the stage's
 * `Inline` draws them and the models measure them.
 */
export function codeSpans(
  text: string
): ReadonlyArray<{ readonly text: string; readonly code: boolean }> {
  return text
    .split(/(`[^`]+`)/)
    .filter((part) => part.length > 0)
    .map((part) =>
      part.startsWith("`") && part.endsWith("`") && part.length > 1
        ? { text: part.slice(1, -1), code: true }
        : { text: part, code: false }
    )
}

/**
 * Text with `code` spans, set as the stage's `Inline` sets it, at `em`: a
 * span with no whitespace between it and the one before continues its word.
 */
export const inline = (
  text: string,
  em: number,
  face: "prose" | "bold" = "prose"
): ReadonlyArray<Run> =>
  codeSpans(text).map((span, i, spans) => ({
    text: span.text,
    face: span.code ? ("mono" as const) : face,
    em: span.code ? em * 0.9 : em,
    touches:
      i > 0 && !/\s$/.test(spans[i - 1]?.text ?? "") && !/^\s/.test(span.text),
  }))

export const lines = (
  runs: ReadonlyArray<Run>,
  width: number,
  em: number
): number => linesOf(runs, width) * lineOf(em)

/** `lines` set `leading-tight`, as a title is. */
export const tight = (
  runs: ReadonlyArray<Run>,
  width: number,
  em: number
): number => linesOf(runs, width) * px(em) * TIGHT

/** The scene's tag: one line of capitals. */
export const TAG: Part = { h: lineOf(0.7), em: 0.7 }

/**
 * A list as the stage draws its items: `em`, indented `pl-[1.2em]`, with
 * `space-y-[<gap>em]` between them.
 */
export function list(
  items: ReadonlyArray<ReadonlyArray<Run>>,
  em: number,
  gap: number,
  within: number = CARD.width
): Part {
  const width = within - px(1.2 * em)
  const h = items.reduce(
    (sum, runs, i) => sum + lines(runs, width, em) + (i > 0 ? px(gap * em) : 0),
    0
  )
  return { h, em }
}
