/**
 * A series: what every video in a set shares (STUDIO ST11), versioned so a
 * video pins one and moves to a newer one on purpose. A series is a folder
 * of versions, `v1.json`, `v2.json`, …; a version is never edited once a
 * video pins it, so a newer one is a new file, and a video renders from the
 * version it pins (`readSeries` in `node.ts`). That holds for the drawn
 * layers too: a version names each burn-in kind's design, and a design is
 * frozen once a published video used it (`@some-ui/burn-ins`).
 *
 * Its content (the music bed, the sound kit) lives on home, in
 * `${STORAGE}/brand` (mounted read-only at `/brand`), the kit under
 * `sounds/` (HYPER4, #2727); never in a repository. A version pins each
 * file by its sum, and `placeBrandFiles` (`node.ts`) copies them into a
 * video's folder, where the renderer refuses one that changed. The repo keeps this schema and a sample of each series
 * in `src/sample/series/`.
 *
 * A version may carry an intro and an outro: scenes the renderer adds to
 * every video that pins it (`withSeries`), each a card, a still, or the
 * brand's own open and close (`brand`: the composition the templates' shape
 * names, `brand-v1`, in the series' theme). Whether a series' videos carry
 * them, and its bed, is policy (`bookends.ts`). They sit just inside the
 * authorship mark's bare cards when the video carries the mark, so the mark
 * still opens and closes the video, and its record counts them as scenes:
 * an agent's idea and wording, drawn by code (`authorship.ts` reads that
 * from the scene, with no case of its own). They are the series', not the
 * video's: a video never writes them, and `review.json` leaves them out, so
 * a note is never pinned to one (`render.ts`).
 */

import { assertNever } from "@some-ui/core-utils"
import type { SessionThemeId } from "@some-ui/styles/theme/registry"
import { z } from "zod"

import {
  BurnInDesignSchema,
  BurnInKindSchema,
  BurnInLayoutSchema,
  BurnInSchema,
  isAuthorship,
  problemsOf,
} from "./cut-list"
import type { Composition, CutList, Parsed, Picture, Shot } from "./cut-list"
import { CastIdSchema, showId, ThemeIdSchema } from "./format"
import { LOOKS } from "./plans"
import { CheckedFileSchema, ms, SOUNDS, TRANSITIONS } from "./vocabulary"
import { VoicesIdSchema } from "./voices"

export const SERIES_SCHEMA = "some-ui.video-series/1"

const even = z
  .number()
  .int()
  .positive()
  .refine((n) => n % 2 === 0, { error: "an even number of pixels" })

/**
 * A scene the series adds to every video: the ground for a card burn-in to
 * draw on, or a still from the series' content, checked by its sum so a
 * pinned version draws the same picture until a new version names another.
 */
/** Whether `w` lies inside the frame. */
const fits = (
  w: z.infer<typeof WindowSchema>,
  frame: { readonly width: number; readonly height: number }
): boolean => w.x + w.width <= frame.width && w.y + w.height <= frame.height

/** A box in the frame's pixels, where a picture sits. */
const WindowSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: even,
  height: even,
})

const SeriesSceneSchema = z.object({
  picture: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("card") }),
    z.object({ kind: z.literal("still"), image: CheckedFileSchema }),
    /**
     * The brand's open (an intro) or close (an outro), drawn by `motion`,
     * one of `@some-ui/video-motion`'s compositions by its folder's name, as
     * a template's `shape.brand.motion` names it (`brandComposition`).
     */
    z.object({
      kind: z.literal("brand"),
      motion: showId,
    }),
  ]),
  durationMs: ms.min(100),
  transitionIn: z.enum(TRANSITIONS).optional(),
  burnIns: z.array(BurnInSchema).default([]),
  /** Its layout for its burn-ins, over the version's own (PDIP2). */
  layout: BurnInLayoutSchema.optional(),
})

export type SeriesScene = z.infer<typeof SeriesSceneSchema>

export const SeriesSchema = z
  .object({
    schema: z.literal(SERIES_SCHEMA),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    version: z.number().int().positive(),
    title: z.string().min(1),
    frame: z.object({
      width: even,
      height: even,
      fps: z.number().int().min(12).max(60),
    }),
    /**
     * The app's theme a page the series draws on a stage is drawn in, so it
     * matches the series' own look: a cards essay's spoken card (C816),
     * which has no format of its own. A video drawn from a format takes its
     * shape's `theme` instead, and never reads this. Absent, the stage draws
     * in the page's own theme.
     */
    theme: ThemeIdSchema.optional(),
    /**
     * The cast such a page's speaking bubbles draw (`CastIdSchema`, C822), as
     * `theme` is its theme. Absent, the flat icons.
     */
    cast: CastIdSchema.optional(),
    /**
     * The voice lanes a video drawn with no format of its own (a cards
     * essay) is said in (`VoicesIdSchema`, C840), as `cast` is its cast.
     * Absent, each speaker keeps one voice for the whole video.
     */
    voices: VoicesIdSchema.optional(),
    /** The colour behind the picture, as `#rrggbb`. */
    ground: z.string().regex(/^#[0-9a-f]{6}$/),
    /** Where the picture sits in the frame, in the frame's pixels. */
    window: WindowSchema,
    /**
     * Where the picture sits in a scene drawn in a given layout, over
     * `window` (#3827): the room that layout's burn-ins leave a picture,
     * such as the cards layout's under the cast's floating corner circles
     * and over the captions. A layout it doesn't name takes `window`.
     */
    windows: z.record(BurnInLayoutSchema, WindowSchema).default({}),
    /** The look a new video in the series starts on. */
    defaultLook: z.enum(LOOKS),
    music: z
      .object({
        bed: CheckedFileSchema,
        /** The bed's level with no voice over it, in dB. */
        gainDb: z.number().max(0).default(-14),
      })
      .optional(),
    /** The sound kit we make (`cues.ts`), by the vocabulary's names. */
    sounds: z.partialRecord(z.enum(SOUNDS), CheckedFileSchema).default({}),
    soundGainDb: z.number().max(0).default(-8),
    /** The design each burn-in kind is drawn in, where a video names none. */
    designs: z.record(BurnInKindSchema, BurnInDesignSchema).default({}),
    /**
     * The layout a scene's burn-ins are drawn in, where the scene names
     * none (PDIP2): `cards`, every version's before it, when absent.
     */
    layout: BurnInLayoutSchema.default("cards"),
    /** The scene every video opens on, inside the authorship mark's intro. */
    intro: SeriesSceneSchema.optional(),
    /** The scene every video closes on, inside the authorship mark's end card. */
    outro: SeriesSceneSchema.optional(),
  })
  .refine(
    (s) =>
      ![s.intro, s.outro].some((scene) => scene?.burnIns.some(isAuthorship)),
    {
      error: "the authorship mark covers the whole video, not one scene",
      path: ["intro"],
    }
  )
  .refine((s) => fits(s.window, s.frame), {
    error: "the window doesn't fit inside the frame",
    path: ["window"],
  })
  .refine((s) => Object.values(s.windows).every((w) => fits(w, s.frame)), {
    error: "a layout's window doesn't fit inside the frame",
    path: ["windows"],
  })

export type Series = z.infer<typeof SeriesSchema>

export function parseSeries(raw: unknown): Parsed<Series> {
  const parsed = SeriesSchema.safeParse(raw)
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, problems: problemsOf(parsed.error, "series") }
}

/** A version's file in its folder: a series', or a show's format (`format.ts`). */
export const versionFile = (version: number): string => `v${version}.json`

/** The version a file in a series' folder holds, or null for any other file. */
export function versionOfFile(name: string): number | null {
  const n = /^v([1-9][0-9]*)\.json$/.exec(name)?.[1]
  return n === undefined ? null : Number(n)
}

/** The ids the series' scenes take in the video, which none of its own may. */
export const SERIES_INTRO = "series-intro"
export const SERIES_OUTRO = "series-outro"

/**
 * The brand's open or close as composition `ref` draws it (HYPER5, #2728):
 * the mark in `theme`, or the composition's own theme with none. A
 * template's brand scenes (`brandPicture`) and a series' (`withSeries`) are
 * both drawn by it.
 */
export const brandComposition = (
  ref: string,
  part: "open" | "close",
  theme: SessionThemeId | undefined
): Composition => ({
  kind: "composition",
  ref,
  variables: { part, ...(theme === undefined ? {} : { theme }) },
  files: [],
})

function pictureOf(id: string, scene: SeriesScene, series: Series): Picture {
  const p = scene.picture
  switch (p.kind) {
    case "card": {
      return { kind: "card" }
    }
    case "still": {
      return { kind: "still", source: p.image.file }
    }
    case "brand": {
      return brandComposition(
        p.motion,
        id === SERIES_INTRO ? "open" : "close",
        series.theme
      )
    }
    default: {
      return assertNever(p)
    }
  }
}

const sceneOf = (id: string, scene: SeriesScene, series: Series): Shot => ({
  id,
  picture: pictureOf(id, scene, series),
  durationMs: scene.durationMs,
  voiceInMs: 0,
  overrides: scene.transitionIn ? { transitionIn: scene.transitionIn } : {},
  burnIns: scene.burnIns,
  ...(scene.layout === undefined ? {} : { layout: scene.layout }),
  idea: { origin: "agent" },
})

/**
 * The video as rendered under `series`: its own scenes with the series'
 * intro and outro added, just inside the bare cards the authorship mark
 * opens and closes on when the video carries it, and first and last when
 * it doesn't. Refuses a video whose own scene takes a series scene's id.
 */
export function withSeries(cut: CutList, series: Series): Parsed<CutList> {
  const added = [
    ...(series.intro ? [SERIES_INTRO] : []),
    ...(series.outro ? [SERIES_OUTRO] : []),
  ]
  const taken = cut.shots.filter((s) => added.includes(s.id))
  if (taken.length > 0) {
    return {
      ok: false,
      problems: taken.map(
        (s) => `${s.id}: the series' own scene takes this id`
      ),
    }
  }
  const intro = series.intro
    ? [sceneOf(SERIES_INTRO, series.intro, series)]
    : []
  const outro = series.outro
    ? [sceneOf(SERIES_OUTRO, series.outro, series)]
    : []
  // `parseCutList` holds a video with the mark to a bare card at each end.
  const inside = cut.burnIns.some(isAuthorship) ? 1 : 0
  const shots = cut.shots
  const head = shots.slice(0, inside)
  const body = shots.slice(inside, shots.length - inside)
  const tail = shots.slice(shots.length - inside)
  return {
    ok: true,
    value: { ...cut, shots: [...head, ...intro, ...body, ...outro, ...tail] },
  }
}
