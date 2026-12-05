/**
 * A character behind its cover (#3659), drawn: the cover's own drawing
 * (`COVER_DRAWINGS`, one per member of `./host-role`'s `COVERS`) and the
 * scene that sets the character behind it, as far out as its exposure says
 * (`./host-exposure`), ghostly and trembling while hidden.
 *
 * The scene is laid out on a stage in its own units (the preview the owner
 * approved, B v2), then scaled into the cast's 96 box, so a covered beat
 * keeps its shot and placement: the character is smaller in it, the cover
 * bigger than the character. The character's own motion (its breath, sway
 * and play) moves it alone; the cover stands still.
 *
 * Nothing here reads a clock or `Math.random`: the same exposure gives the
 * same bytes.
 */

import { el, INK, type CastNode } from "./cast"
import { lerp, num } from "./host-draw"
import type { Exposure } from "./host-exposure"
import type { Cover } from "./host-role"

/** Where the scene's parts stand on the stage, in its units. */
const COVER_STAGE = {
  /** The stage's extent, which the 96 box shows. */
  fromX: 40,
  toX: 600,
  fromY: 170,
  toY: 830,
  /** The character's size, its height on the ground, and its left edge hidden and out. */
  figureSize: 330,
  figureY: 360,
  hiddenX: 70,
  outX: 225,
  /** How much fainter it shows wholly ghostly. */
  ghostFade: 0.2,
} as const

/** A drawing of a cover, its ids from `id`. */
type CoverDrawing = (id: (name: string) => string) => ReadonlyArray<CastNode>

const stop = (offset: number, colour: string): CastNode =>
  el("stop", { offset: num(offset), "stop-color": colour })

/** A band of gold cloth across the dummy at `y`, with its stitch. */
const band = (y: number, gold: string): ReadonlyArray<CastNode> => [
  el("path", {
    d: `M85 ${y}Q190 ${y + 16} 295 ${y}L295 ${y + 46}Q190 ${y + 62} 85 ${y + 46}Z`,
    fill: `url(#${gold})`,
    stroke: "#3a2c10",
    "stroke-width": 2,
  }),
  el("path", {
    d: `M90 ${y + 23}Q190 ${y + 39} 290 ${y + 23}`,
    fill: "none",
    stroke: "#5a4920",
    "stroke-width": 2,
    "stroke-dasharray": "7 5",
  }),
]

/** A strap handle on the dummy's far side, from `y`. */
const strap = (y: number): CastNode =>
  el("path", {
    d: `M90 ${y}C58 ${y} 58 ${y + 64} 90 ${y + 64}`,
    fill: "none",
    stroke: "#141414",
    "stroke-width": 10,
    "stroke-linecap": "round",
  })

/** Each cover, drawn on the stage. */
export const COVER_DRAWINGS: Readonly<Record<Cover, CoverDrawing>> = {
  /** A football tackling dummy: red vinyl, two gold bands, a stitched cap, straps behind. */
  "tackling-dummy": (id) => {
    const vinyl = id("vinyl")
    const gold = id("gold")
    const cap = id("cap")
    const shade = id("shade")
    return [
      el("defs", {}, [
        el("linearGradient", { id: vinyl, x1: 0, y1: 0, x2: 1, y2: 0 }, [
          stop(0, "#4d0000"),
          stop(0.2, "#8a0000"),
          stop(0.45, "#c41a1a"),
          stop(0.6, "#b30f0f"),
          stop(0.82, "#6e0000"),
          stop(1, "#3a0000"),
        ]),
        el("linearGradient", { id: gold, x1: 0, y1: 0, x2: 1, y2: 0 }, [
          stop(0, "#6e5a2a"),
          stop(0.35, "#e2c27a"),
          stop(0.6, "#cdab5f"),
          stop(1, "#5a4920"),
        ]),
        el("radialGradient", { id: cap, cx: 0.45, cy: 0.4, r: 0.7 }, [
          stop(0, "#e8473f"),
          stop(0.6, "#b3120f"),
          stop(1, "#5c0000"),
        ]),
        el("radialGradient", { id: shade, cx: 0.5, cy: 0.5, r: 0.5 }, [
          el("stop", { offset: 0, "stop-color": "#000", "stop-opacity": 0.45 }),
          el("stop", { offset: 1, "stop-color": "#000", "stop-opacity": 0 }),
        ]),
      ]),
      el("ellipse", {
        cx: 220,
        cy: 792,
        rx: 165,
        ry: 26,
        fill: `url(#${shade})`,
      }),
      strap(280),
      strap(640),
      el("path", {
        d: "M85 230L85 760Q190 806 295 760L295 230Z",
        fill: `url(#${vinyl})`,
        stroke: "#2a0000",
        "stroke-width": 3,
      }),
      el("path", {
        d: "M150 250V760M232 250V766",
        stroke: "#2a0000",
        "stroke-width": 2,
        "stroke-dasharray": "9 7",
        opacity: 0.6,
      }),
      ...band(330, gold),
      ...band(610, gold),
      el("rect", {
        x: 240,
        y: 258,
        width: 16,
        height: 480,
        rx: 8,
        fill: "#ffffff",
        opacity: 0.16,
      }),
      el("ellipse", {
        cx: 190,
        cy: 230,
        rx: 105,
        ry: 32,
        fill: `url(#${cap})`,
        stroke: "#2a0000",
        "stroke-width": 3,
      }),
      el("ellipse", {
        cx: 190,
        cy: 230,
        rx: 90,
        ry: 25,
        fill: "none",
        stroke: "#f3c0c0",
        "stroke-width": 2,
        "stroke-dasharray": "7 5",
        opacity: 0.7,
      }),
    ]
  },
}

/**
 * The ghost: a pale yellow wash and glow, as strong as `g` (0 to 1). The
 * colours are the preview's.
 */
function ghostFilter(id: string, g: number): CastNode {
  const keep = num(0.6 + 0.4 * (1 - g))
  return el("filter", { id, x: -0.2, y: -0.2, width: 1.4, height: 1.4 }, [
    el("feColorMatrix", {
      in: "SourceGraphic",
      type: "matrix",
      values: `${keep} 0 0 0 ${num(0.35 * g)} 0 ${keep} 0 0 ${num(0.32 * g)} 0 0 ${keep} 0 ${num(0.12 * g)} 0 0 0 1 0`,
      result: "washed",
    }),
    el("feGaussianBlur", {
      in: "SourceAlpha",
      stdDeviation: 9,
      result: "blur",
    }),
    el("feFlood", {
      "flood-color": "#fff3a6",
      "flood-opacity": num(0.55 * g),
      result: "tint",
    }),
    el("feComposite", {
      in: "tint",
      in2: "blur",
      operator: "in",
      result: "glow",
    }),
    el("feMerge", {}, [
      el("feMergeNode", { in: "glow" }),
      el("feMergeNode", { in: "washed" }),
    ]),
  ])
}

/**
 * `figure` (the character's drawing in the 96 box, its breath and motion in
 * `motion`) set behind `cover` as far out as `exposure` says, the whole
 * scene scaled into the 96 box. Its ids from `idPrefix`.
 */
export function behindCover(
  cover: Cover,
  figure: ReadonlyArray<CastNode>,
  motion: string,
  exposure: Exposure,
  idPrefix: string
): ReadonlyArray<CastNode> {
  const S = COVER_STAGE
  const w = S.toX - S.fromX
  const h = S.toY - S.fromY
  const k = 96 / Math.max(w, h)
  const g = exposure.ghost
  const x = lerp(S.hiddenX, S.outX, exposure.reach)
  const ghost = `${idPrefix}-ghost`
  const placed = el(
    "g",
    {
      transform: `translate(${num(x)} ${S.figureY}) scale(${num(S.figureSize / 96)}) translate(${num(exposure.tremor)} 0)`,
    },
    [el("g", { transform: motion }, figure)]
  )
  const character =
    g <= 0.01
      ? placed
      : el(
          "g",
          {
            opacity: num(1 - S.ghostFade * g),
            filter: `url(#${ghost})`,
          },
          [placed]
        )
  return [
    el(
      "g",
      {
        transform: `translate(${num((96 - w * k) / 2)} ${num((96 - h * k) / 2)}) scale(${num(k)}) translate(${-S.fromX} ${-S.fromY})`,
        "data-part": `cover-${cover}`,
      },
      [
        ...(g <= 0.01 ? [] : [el("defs", {}, [ghostFilter(ghost, g)])]),
        el("ellipse", {
          cx: num(x + S.figureSize / 2),
          cy: S.figureY + S.figureSize * 0.92,
          rx: num(S.figureSize * 0.3),
          ry: num(S.figureSize * 0.05),
          fill: INK,
          opacity: num(0.3 * (1 - 0.5 * g)),
        }),
        character,
        ...COVER_DRAWINGS[cover]((name) => `${idPrefix}-${cover}-${name}`),
      ]
    ),
  ]
}
