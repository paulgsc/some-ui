/**
 * The stages a character plays on (#3591), drawn: one entry of
 * `STAGE_DRAWINGS` per member of `./host-role`'s `STAGES`, as a layer behind
 * the character and one over it, both inside its bubble.
 *
 * The water (#4177) is the owner's idea for how a voice of theirs sounds:
 * "like I'm in a pool of water". It never sits still: its surface and light
 * sway, small air bubbles rise, and breath leaves the mask with each word,
 * more of it on a louder one. The character floats in it.
 *
 * Nothing here reads a clock or `Math.random`: the same seed, t and words
 * give the same bytes.
 */

import { unitIntervalsBySeed } from "@some-ui/core-utils"

import { el, type CastNode } from "./cast"
import { clamp, num, smooth, TAU } from "./host-draw"
import type { HeardWord } from "./host-exposure"
import type { Stage } from "./host-role"

/** A stage at a moment, in the bubble's 96 box: what is behind the character, and what is over it. */
export type StageLayers = {
  readonly under: ReadonlyArray<CastNode>
  readonly over: ReadonlyArray<CastNode>
}

type StageDrawing = (
  seed: number,
  tMs: number,
  words: ReadonlyArray<HeardWord>,
  id: (name: string) => string
) => StageLayers

/** An air bubble on its way up: where it is, its size, and how clear. */
type Air = {
  readonly x: number
  readonly y: number
  readonly r: number
  readonly opacity: number
}

const WATER = {
  /** The surface, a little under the bubble's top. */
  surfaceY: 10,
  /** The bubbles always rising: how many at once, and how long each takes. */
  risers: 7,
  riseMs: 5200,
  /** Where the mask's valve lets breath out, and how long a breath rises. */
  valve: { x: 70, y: 77 },
  breathMs: 1900,
  /** The fewest and most bubbles a word lets out, by its loudness. */
  breath: { least: 1, most: 5 },
} as const

/** The surface's height at `x`, swaying. */
const surfaceAt = (x: number, s: number): number =>
  WATER.surfaceY +
  1.3 * Math.sin(x / 9 + (TAU * s) / 3.8) +
  0.7 * Math.sin(x / 5 - (TAU * s) / 2.6)

/** A line across the bubble through `at`'s heights. */
const across = (at: (x: number) => number): string =>
  Array.from({ length: 49 }, (_, i) => i * 2)
    .map((x, i) => `${i === 0 ? "M" : "L"}${String(x)} ${num(at(x))}`)
    .join("")

/** The bubbles always rising, each on its own column, over and over. */
function risersAt(seed: number, tMs: number): ReadonlyArray<Air> {
  const r = unitIntervalsBySeed(seed ^ 0x5bd1e995)
  return Array.from({ length: WATER.risers }, () => {
    const [column, phase, size, sway] = [r(), r(), r(), r()]
    const u = (tMs / WATER.riseMs + phase) % 1
    return {
      x: 10 + 76 * column + 2 * Math.sin(TAU * (2 * u + sway)),
      y: 96 - u * (96 - WATER.surfaceY),
      r: 0.7 + 1.1 * size,
      opacity: 0.75 * smooth(u * 6) * smooth((1 - u) * 8),
    }
  })
}

/** The breath of the words said lately: a few bubbles each, from the valve up. */
function breathAt(
  seed: number,
  tMs: number,
  words: ReadonlyArray<HeardWord>
): ReadonlyArray<Air> {
  const { least, most } = WATER.breath
  return (
    words
      .filter((w) => w.startMs <= tMs && tMs - w.startMs < WATER.breathMs + 400)
      // A word repeated across a scene's steps (`framedBeats`) is breathed once.
      .filter(
        (w, i, all) => all.findIndex((x) => x.startMs === w.startMs) === i
      )
      .flatMap((w) => {
        const r = unitIntervalsBySeed((seed ^ Math.round(w.startMs * 7)) >>> 0)
        const loud = clamp(w.level ?? 0.4, 0, 1)
        const count = Math.round(least + (most - least) * loud)
        return Array.from({ length: count }, (_, k) => {
          const [drift, size, sway] = [r(), r(), r()]
          const u = (tMs - w.startMs - k * 90) / WATER.breathMs
          if (u <= 0 || u >= 1) return null
          const { x, y } = WATER.valve
          return {
            x:
              x +
              (4 + 9 * drift) * smooth(u * 2) +
              1.6 * Math.sin(TAU * (2 * u + sway)),
            y: y - u * (y - WATER.surfaceY),
            r: (0.9 + 1.5 * size) * (0.8 + 0.5 * loud) * (0.7 + 0.5 * u),
            opacity: smooth(u * 10) * smooth((1 - u) * 6),
          }
        }).filter((a) => a !== null)
      })
  )
}

const air = ({ x, y, r, opacity }: Air): CastNode =>
  el("g", { opacity: num(opacity) }, [
    el("circle", {
      cx: num(x),
      cy: num(y),
      r: num(r),
      fill: "#e6fbff",
      "fill-opacity": 0.28,
      stroke: "#e6fbff",
      "stroke-width": 0.5,
    }),
    el("circle", {
      cx: num(x - 0.35 * r),
      cy: num(y - 0.35 * r),
      r: num(0.28 * r),
      fill: "#ffffff",
    }),
  ])

/** A shaft of light from the surface, leaning as it sways. */
const shaft = (
  x: number,
  width: number,
  s: number,
  period: number
): CastNode => {
  const lean = 7 * Math.sin((TAU * s) / period + x)
  return el("path", {
    d: `M${num(x)} 13L${num(x + width)} 13L${num(x + 2.1 * width + 14 + lean)} 96L${num(x + 6 + lean)} 96Z`,
    fill: "#dff8ff",
    opacity: num(0.13 + 0.05 * Math.sin((TAU * s) / (period * 0.7) + x)),
  })
}

/** Light bent by the surface, a net of soft lines drifting over everything in the water. */
const ripple = (y: number, s: number, k: number): CastNode =>
  el("path", {
    d: across(
      (x) =>
        y +
        2.6 * Math.sin(x / 7.5 + (TAU * s) / 4.4 + k) +
        1.7 * Math.sin(x / 4.2 - (TAU * s) / 3.1 + 2 * k)
    ),
    fill: "none",
    stroke: "#e9fcff",
    "stroke-width": 1,
    "stroke-linecap": "round",
    opacity: num(0.16 + 0.07 * Math.sin((TAU * s) / 3.3 + k)),
  })

const STAGE_DRAWINGS: Readonly<Record<Stage, StageDrawing>> = {
  water: (seed, tMs, words, id) => {
    const s = tMs / 1000
    const depth = id("depth")
    const surface = across((x) => surfaceAt(x, s))
    return {
      under: [
        el("defs", {}, [
          el("linearGradient", { id: depth, x1: 0, y1: 0, x2: 0, y2: 1 }, [
            el("stop", { offset: 0, "stop-color": "#4cc3e6" }),
            el("stop", { offset: 0.45, "stop-color": "#1f86bd" }),
            el("stop", { offset: 1, "stop-color": "#0c3f74" }),
          ]),
        ]),
        el("path", {
          d: `${surface}L96 96L0 96Z`,
          fill: `url(#${depth})`,
          "data-part": "water",
        }),
        shaft(16, 9, s, 6.8),
        shaft(38, 6, s, 5.6),
        shaft(58, 10, s, 7.4),
        // Behind the character, so none crosses its face.
        ...risersAt(seed, tMs).map(air),
      ],
      over: [
        el("path", {
          d: `${surface}L96 96L0 96Z`,
          fill: "#2a9bd0",
          opacity: 0.07,
        }),
        ripple(34, s, 0),
        ripple(58, s, 2.1),
        ripple(82, s, 4.2),
        ...breathAt(seed, tMs, words).map(air),
        el("path", {
          d: surface,
          fill: "none",
          stroke: "#f2fdff",
          "stroke-width": 1.1,
          opacity: 0.85,
        }),
      ],
    }
  },
}

/** `stage` at `tMs`, with the breath of `words`. Its ids from `idPrefix`. */
export const stageLayers = (
  stage: Stage,
  seed: number,
  tMs: number,
  words: ReadonlyArray<HeardWord>,
  idPrefix: string
): StageLayers =>
  STAGE_DRAWINGS[stage](
    seed,
    tMs,
    words,
    (name) => `${idPrefix}-${stage}-${name}`
  )

/** How far each stage carries the character standing in it, as a transform. */
const DRIFTS: Readonly<Record<Stage, (s: number, phase: number) => string>> = {
  water: (s, phase) =>
    `translate(${num(0.9 * Math.sin((TAU * s) / 7.3 + phase))} ${num(-2 + 2.1 * Math.sin((TAU * s) / 4.6 + phase))}) rotate(${num(2.6 * Math.sin((TAU * s) / 6.1 + phase))} 48 56)`,
}

/** The slow float of a character on `stage` at `tMs`. */
export const afloat = (stage: Stage, seed: number, tMs: number): string =>
  DRIFTS[stage](tMs / 1000, (seed % 97) / 15)
