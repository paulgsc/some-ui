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

import { el, type CastNode } from "./cast"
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

/** The tackling dummy on the stage: its left edge, width, top and bottom. */
const DUMMY = { x: 85, w: 210, top: 190, bot: 790 } as const

/** Each cover, drawn on the stage (the preview the owner approved, B v2). */
export const COVER_DRAWINGS: Readonly<Record<Cover, CoverDrawing>> = {
  /** A sideline tackling dummy: a vinyl cylinder, stitched seams, gold bands, handles on its far side, a ground shadow. */
  "tackling-dummy": (id) => {
    const { x, w, top, bot } = DUMMY
    const cx = x + w / 2
    const vinyl = id("vinyl")
    const band = id("band")
    const cap = id("cap")
    const shade = id("shade")
    return [
      el("defs", {}, [
        el("linearGradient", { id: vinyl, x1: 0, y1: 0, x2: 1, y2: 0 }, [
          stop(0, "#4d0000"),
          stop(0.18, "#8a0000"),
          stop(0.42, "#c41a1a"),
          stop(0.55, "#b30f0f"),
          stop(0.85, "#6e0000"),
          stop(1, "#3a0000"),
        ]),
        el("linearGradient", { id: band, x1: 0, y1: 0, x2: 1, y2: 0 }, [
          stop(0, "#6e5a2a"),
          stop(0.42, "#e2c27a"),
          stop(0.55, "#cdab5f"),
          stop(1, "#5a4920"),
        ]),
        el("radialGradient", { id: cap, cx: 0.45, cy: 0.4, r: 0.7 }, [
          stop(0, "#cc2222"),
          stop(1, "#5a0000"),
        ]),
        el("radialGradient", { id: shade, cx: 0.5, cy: 0.5, r: 0.5 }, [
          el("stop", { offset: 0, "stop-color": "#000", "stop-opacity": 0.55 }),
          el("stop", { offset: 1, "stop-color": "#000", "stop-opacity": 0 }),
        ]),
      ]),
      el("ellipse", {
        cx: cx + 30,
        cy: bot + 6,
        rx: num(w * 0.72),
        ry: 26,
        fill: `url(#${shade})`,
      }),
      el("path", {
        d: `M${x} ${top}L${x} ${bot}A${w / 2} 22 0 0 0 ${x + w} ${bot}L${x + w} ${top}Z`,
        fill: `url(#${vinyl})`,
      }),
      ...[330, 610].flatMap((y) => [
        el("path", {
          d: `M${x} ${y}L${x} ${y + 46}A${w / 2} 20 0 0 0 ${x + w} ${y + 46}L${x + w} ${y}A${w / 2} 20 0 0 1 ${x} ${y}Z`,
          fill: `url(#${band})`,
        }),
        el("path", {
          d: `M${x + 6} ${y + 4}A${w / 2 - 6} 18 0 0 0 ${x + w - 6} ${y + 4}`,
          fill: "none",
          stroke: "#3d2f10",
          "stroke-width": 1.6,
          "stroke-dasharray": "5 5",
          opacity: 0.6,
        }),
      ]),
      ...[cx - 46, cx + 52].map((sx) =>
        el("path", {
          d: `M${sx} ${top + 20}L${sx} ${bot - 10}`,
          stroke: "#2a0000",
          "stroke-width": 1.8,
          "stroke-dasharray": "7 6",
          opacity: 0.5,
        })
      ),
      el("ellipse", {
        cx,
        cy: top,
        rx: w / 2,
        ry: 22,
        fill: `url(#${cap})`,
        stroke: "#3a0000",
        "stroke-width": 3,
      }),
      el("ellipse", {
        cx,
        cy: top,
        rx: w / 2 - 12,
        ry: 15,
        fill: "none",
        stroke: "#2a0000",
        "stroke-width": 1.6,
        "stroke-dasharray": "6 5",
        opacity: 0.7,
      }),
      ...[430, 520].flatMap((hy) => [
        el("path", {
          d: `M${x + 4} ${hy}q-34 4 -30 34q2 24 30 22`,
          fill: "none",
          stroke: "#1a1a1a",
          "stroke-width": 9,
          "stroke-linecap": "round",
        }),
        el("path", {
          d: `M${x + 4} ${hy}q-34 4 -30 34`,
          fill: "none",
          stroke: "#555",
          "stroke-width": 2.5,
          opacity: 0.6,
        }),
      ]),
      el("path", {
        d: `M${x + 34} ${top + 30}L${x + 34} ${bot - 30}`,
        stroke: "#ffffff",
        "stroke-opacity": 0.16,
        "stroke-width": 16,
        "stroke-linecap": "round",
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
  const shadow = el("ellipse", {
    cx: num(x + S.figureSize / 2),
    cy: num(S.figureY + S.figureSize * 0.9),
    rx: num(S.figureSize * 0.26),
    ry: 12,
    fill: "#000",
    opacity: num(0.3 * (1 - 0.5 * g)),
  })
  const character =
    g <= 0.05
      ? el("g", {}, [shadow, placed])
      : el(
          "g",
          {
            opacity: num(1 - S.ghostFade * g),
            filter: `url(#${ghost})`,
          },
          [shadow, placed]
        )
  return [
    el(
      "g",
      {
        transform: `translate(${num((96 - w * k) / 2)} ${num((96 - h * k) / 2)}) scale(${num(k)}) translate(${-S.fromX} ${-S.fromY})`,
        "data-part": `cover-${cover}`,
      },
      [
        ...(g <= 0.05 ? [] : [el("defs", {}, [ghostFilter(ghost, g)])]),
        character,
        ...COVER_DRAWINGS[cover]((name) => `${idPrefix}-${cover}-${name}`),
      ]
    ),
  ]
}
