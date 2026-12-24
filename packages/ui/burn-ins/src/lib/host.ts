/**
 * The host (HOST1, #3522): the essays' living cast as a burn-in kind. The
 * characters, their emotions, ceremonies, shots and placements are closed
 * unions keyed by character, and the drawing is a pure function of the beats,
 * a seed and t, both in `@some-ui/styles/brand/host`, where the Cast wing and
 * the signature read them too. This module is what the video adds: the cut
 * list's params checked against those unions, and the host drawn over the
 * frame's safe area.
 *
 * In the cards layout the host claims no region (C1485): it is a layer of its
 * own over the card, which keeps its whole room, so it may cover part of what
 * any other burn-in draws, except the captions: its area is the safe area
 * above the lower third (HOST5, #3526), so no shot covers what is said. On a
 * sideline (PDIP2) and by the captions under a card it points at (C2967) it stands in a region of its own and claims it. A speaking beat
 * names its words (`words`, on the video's clock), which its mouth and notes
 * ride on; every beat lives, speaking or not (C1567). In the cards layout `boxesOf` gives it no box, and so `clash` and the placement tests
 * never weigh it against another kind; `hostBox` gives where it is drawn, for
 * its own tests and the stage.
 */

import {
  hostAt as castHostAt,
  CEREMONIES,
  EMOTIONS,
  FRAMES,
  placedBox,
  PLACEMENTS,
  SHOT_SIZE,
  SHOTS,
  type Beat,
  type HostFrame as CastHostFrame,
  type HostCharacter,
} from "@some-ui/styles/brand/host"
import type { SpokenWordOf } from "@some-ui/styles/brand/host-live"
import { COVERS, ROLES } from "@some-ui/styles/brand/host-role"
import { z } from "zod"

import { geometryOf, LANDSCAPE, type Box, type Geometry } from "./geometry"
import type { Parsed } from "./parsed"

/** The host's looks; a published video's is never edited, a change is a new design. */
export const HOST_DESIGNS = ["cast-v1"] as const

const SpotSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
})

const common = {
  atMs: z.number().nonnegative(),
  shot: z.enum(SHOTS),
  placement: z.enum(PLACEMENTS),
  speaking: z.boolean(),
  opacity: z.number().min(0).max(1).optional(),
  lookAt: SpotSchema.optional(),
  target: SpotSchema.optional(),
  frame: z.enum(FRAMES).optional(),
  /** What it hears others say, on the video's clock: its play waits for a pause in the conversation (#3580). */
  hears: z
    .array(
      z.strictObject({
        startMs: z.number().nonnegative(),
        endMs: z.number().nonnegative(),
      })
    )
    .refine(
      (ws) =>
        ws.every(
          (w, i) =>
            w.endMs >= w.startMs &&
            (i === 0 || w.startMs >= (ws[i - 1]?.startMs ?? 0))
        ),
      {
        error: "each heard word ends after it starts, and they come in order",
      }
    )
    .optional(),
}

/** A word as said, on the video's clock, with the notes it carries in `emotions`' terms (`@some-ui/styles/brand/host-live`). */
const wordsOf = <C extends HostCharacter>(
  emotions: (typeof EMOTIONS)[C]
): z.ZodType<ReadonlyArray<SpokenWordOf<C>>> =>
  z
    .array(
      z.strictObject({
        startMs: z.number().nonnegative(),
        endMs: z.number().nonnegative(),
        stress: z.number().min(0).max(1).optional(),
        level: z.number().min(0).max(1).optional(),
        notes: z
          .array(
            z.strictObject({
              emotion: z.enum(emotions),
              weight: z.number().min(0).max(1),
            })
          )
          .optional(),
        cue: z.boolean().optional(),
      })
    )
    .refine(
      (ws) =>
        ws.every(
          (w, i) =>
            w.endMs >= w.startMs &&
            (i === 0 || w.startMs >= (ws[i - 1]?.startMs ?? 0))
        ),
      {
        error: "each word ends after it starts, and the words come in order",
      }
    )

/**
 * A beat in the cut list: its `character` decides which emotions,
 * ceremonies and roles it may name (a beat with no role is the character's
 * everyday self, HOST7). Strict, so a ceremony on a character that has none
 * is refused rather than dropped.
 */
const BeatSchema = z.discriminatedUnion("character", [
  z.strictObject({
    ...common,
    character: z.literal("tin-owlet"),
    emotion: z.enum(EMOTIONS["tin-owlet"]),
    words: wordsOf<"tin-owlet">(EMOTIONS["tin-owlet"]).optional(),
    role: z.enum(ROLES["tin-owlet"]).optional(),
  }),
  z.strictObject({
    ...common,
    character: z.literal("mochi"),
    emotion: z.enum(EMOTIONS.mochi),
    words: wordsOf<"mochi">(EMOTIONS.mochi).optional(),
    role: z.enum(ROLES.mochi).optional(),
    animation: z.enum(CEREMONIES.mochi).optional(),
    /** What Mochi hides behind while it speaks the owner's own take (#3659). */
    cover: z.enum(COVERS).optional(),
  }),
])

export const HostParamsSchema = z.object({
  /** What the idle life is seeded with: the same seed, the same blinks and glances. */
  seed: z.number().int().nonnegative(),
  /** The beats, in the order they start. */
  beats: z
    .array(BeatSchema)
    .min(1)
    .refine(
      (beats) =>
        beats.every((b, i) => i === 0 || b.atMs >= (beats[i - 1]?.atMs ?? 0)),
      { error: "the beats start in order" }
    )
    .refine(
      (beats) => beats.every((b) => !b.speaking || b.words !== undefined),
      {
        error:
          "a speaking beat names its words (HOST5): the mouth moves with them",
      }
    )
    .refine(
      (beats) =>
        beats.every(
          (b) =>
            b.character !== "mochi" ||
            b.cover === undefined ||
            (b.words !== undefined &&
              b.words.length > 0 &&
              b.words.every((w) => w.level !== undefined))
        ),
      {
        error:
          "a beat behind a cover names its words, each with its level (#3659): how far out it shows follows them",
      }
    ),
})

export type HostParams = z.infer<typeof HostParamsSchema>

/** The host's beats and seed, checked, and the area it is drawn over. */
export type HostDrawing = {
  readonly seed: number
  readonly beats: ReadonlyArray<Beat>
  readonly area: Box
  /**
   * The region it stands in and claims: its sideline (PDIP2), or its end of
   * the captions under a card (C2967); null in the
   * cards layout, where it floats (C1485).
   */
  readonly stage: SidelineStage | "captions" | null
}

/** The sidelines a host may stand on. */
type SidelineStage = "stage-left" | "stage-right"

/**
 * Where each character stands in a conversation essay's sideline (PDIP2,
 * the owner's layout on #3668): Mochi, the owner, on the left behind the
 * cover; Tin Bird, the agent, on the right. Keyed by the host's closed
 * characters, so a new one is given a side here.
 */
const SIDELINE_SIDES = {
  mochi: "stage-left",
  "tin-owlet": "stage-right",
} as const satisfies Readonly<Record<HostCharacter, SidelineStage>>

/** The layouts the host is drawn in. */
export type HostGeometry =
  | Geometry
  | Geometry<"sideline-talk">
  | Geometry<"sideline-card">
  | Geometry<"cast-cards">

/** What the host shows at a moment; null before it has anything to show. */
export type HostFrame = CastHostFrame | null

/** The safe area above the lower third, where the captions are: the host never covers them (HOST5). */
const aboveCaptions = (g: Geometry): Box => {
  const band = g.regions["lower-third"]
  return { ...g.safeArea, height: Math.max(0, band.y - g.safeArea.y) }
}

/**
 * The host's params set over its area: in the cards layout, the frame's
 * safe area above the captions; in a sideline layout, its character's own
 * sideline (`SIDELINE_SIDES`), so a host there is one character. A card's
 * panel covers the left sideline, so Mochi isn't drawn in `sideline-card`.
 * By the captions (`cast-cards`) it is one character too, on a long
 * shot at either end of them: any closer would cover the card.
 */
export function drawHost(
  params: HostParams,
  g: HostGeometry
): Parsed<HostDrawing> {
  const { seed, beats } = params
  if (g.layout === "cards")
    return {
      ok: true,
      value: { seed, beats, area: aboveCaptions(g), stage: null },
    }
  const characters = new Set(beats.map((b) => b.character))
  const character = beats[0]?.character
  if (character === undefined || characters.size > 1)
    return {
      ok: false,
      problems: ["on a stage a host is one character, on its own side"],
    }
  if (g.layout === "cast-cards") return byCaptions(params, g, character)
  const stage = SIDELINE_SIDES[character]
  const area =
    stage === "stage-right"
      ? g.regions["stage-right"]
      : g.layout === "sideline-talk"
        ? g.regions["stage-left"]
        : null
  if (area === null)
    return {
      ok: false,
      problems: [
        `the card's panel covers the left sideline, where ${character} stands`,
      ],
    }
  return { ok: true, value: { seed, beats, area, stage } }
}

/** The area whose lower corners, on a long shot, are the two ends of the captions. */
function captionsArea(g: Geometry<"cast-cards">): Box {
  const { "cast-left": left, "cast-right": right } = g.regions
  const height = left.height / SHOT_SIZE.long
  return {
    x: left.x,
    y: left.y + left.height - height,
    width: right.x + right.width - left.x,
    height,
  }
}

/** The area a character stands in where it may point, in the 16:9: over a picture, or by the captions under a card (C2967). */
function pointingArea(layout: PointingLayout): Box {
  const g = geometryOf(LANDSCAPE, layout)
  return g.layout === "cast-cards"
    ? captionsArea(g)
    : aboveCaptions(geometryOf(LANDSCAPE))
}

/** The layouts a character points in. */
export type PointingLayout = "cards" | "cast-cards"

/** A place in the 16:9 frame, each way from 0 to 1. */
type Place = { readonly x: number; readonly y: number }

/**
 * A place in the frame as the host's own area has it (`lookAt`, `target`):
 * the area's nearest point, since only which way it is matters to a host.
 */
export function pointFrom(at: Place, layout: PointingLayout): Place {
  const area = pointingArea(layout)
  const within = (v: number): number => Math.min(1, Math.max(0, v))
  return {
    x: within((at.x * LANDSCAPE.width - area.x) / area.width),
    y: within((at.y * LANDSCAPE.height - area.y) / area.height),
  }
}

/**
 * How far from level a character is drawn pointing at `at`, in degrees, from
 * either side of the frame: past 35, its body hides the wing (`host.ts` in
 * `@some-ui/styles`).
 */
export function pointTilts(
  at: Place,
  layout: PointingLayout
): Readonly<Record<"bottom-left" | "bottom-right", number>> {
  const area = pointingArea(layout)
  const place = pointFrom(at, layout)
  const tilt = (side: "bottom-left" | "bottom-right"): number => {
    const box = placedBox(area, "long", side)
    const dx = area.x + place.x * area.width - (box.x + box.width / 2)
    const dy = area.y + place.y * area.height - (box.y + box.height / 2)
    return (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI
  }
  return {
    "bottom-left": tilt("bottom-left"),
    "bottom-right": tilt("bottom-right"),
  }
}

/** The host set by the captions, at one end of them (C2967). */
function byCaptions(
  { seed, beats }: HostParams,
  g: Geometry<"cast-cards">,
  character: HostCharacter
): Parsed<HostDrawing> {
  if (
    beats.some(
      (b) =>
        b.shot !== "long" ||
        (b.placement !== "bottom-left" && b.placement !== "bottom-right")
    )
  )
    return {
      ok: false,
      problems: [
        `by the captions ${character} is a long shot at one end of them: any other covers what the scene shows`,
      ],
    }
  return {
    ok: true,
    value: { seed, beats, area: captionsArea(g), stage: "captions" },
  }
}

/** What the host shows `t` ms into its run. */
export const hostAt = (d: HostDrawing, t: number): HostFrame =>
  castHostAt(d.beats, d.seed, t, d.area)

/** Where the host is drawn at a moment: what it claims on a sideline (PDIP2) or by the captions (C2967); in the cards layout it claims nothing (C1485). */
export const hostBox = (f: HostFrame): ReadonlyArray<Box> =>
  f === null ? [] : [f.box]
