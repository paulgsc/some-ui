/**
 * The backgrounds index (#3827): the reusable pictures a video essay, demo
 * or promo can show, kept on Drive in `podcast/backgrounds` beside its
 * `index.json`, never in the repo. Phone clips already screened for
 * personal data, promos composed from them, and stills drawn by code. An
 * essay names one by its file's name, `promo("constellation")` or
 * `pic("chart-history")`, and the index says which file that is.
 *
 * The index is data the session that adds an asset writes; this is its
 * schema, versioned: a field whose meaning changes is a new version.
 */

import { z } from "zod"

import type { Parsed } from "./cut-list"

export const BACKGROUNDS_SCHEMA = "podcast.backgrounds/1"

const DriveId = z.string().regex(/^[A-Za-z0-9_-]{10,}$/u)

/** A file under the folder, by its path from it: `promos/learning.mp4`. */
const AssetFile = z
  .string()
  .regex(
    /^(?:[a-z0-9][a-z0-9-]*\/)*[a-z0-9][a-z0-9-]*\.(?:mp4|png)$/u,
    "a path under the folder, lower-case, to an .mp4 or .png"
  )

const common = {
  file: AssetFile,
  id: DriveId,
  /** What a viewer sees in it, in plain words. */
  shows: z.string().min(1),
  size: z.string().min(1),
  /** What personal data it holds: none, once screened. */
  personalData: z.string().min(1),
  /** The episode it was made for. */
  episode: z.string().min(1),
}

/** A span of the recording it was cut from, in seconds. */
const Range = z
  .tuple([z.number().nonnegative(), z.number().nonnegative()])
  .refine(([from, to]) => from < to, "a range ends after it starts")

const PhoneClipSchema = z.object({
  ...common,
  kind: z.literal("phone-clip"),
  sourceRange_s: Range,
  duration_s: z.number().positive(),
  screened: z.string().min(1),
  from: z.string().min(1),
})

const PromoSchema = z.object({
  ...common,
  kind: z.literal("promo"),
  duration_s: z.number().positive(),
  /** Each column's ranges of the recording, played in order. */
  columns: z.record(z.string(), z.array(Range)),
  columnNote: z.string().optional(),
  screened: z.string().min(1),
  from: z.string().min(1),
  usedIn: z.string().optional(),
})

const StillSchema = z.object({
  ...common,
  kind: z.literal("still"),
  drawnFrom: z.string().min(1),
  /** When another essay may show it, and when it should redraw its own. */
  reuse: z.string().min(1),
  /** The part of the frame that holds the picture (the cut list's still `content`). */
  content: z
    .object({
      x: z.number().int().nonnegative(),
      y: z.number().int().nonnegative(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .optional(),
})

const AssetSchema = z.discriminatedUnion("kind", [
  PhoneClipSchema,
  PromoSchema,
  StillSchema,
])

export type BackgroundAsset = z.infer<typeof AssetSchema>

/** An asset's name: its file's, without folder or extension. */
export const assetName = (a: Pick<BackgroundAsset, "file">): string =>
  a.file.replace(/^.*\//u, "").replace(/\.[a-z0-9]+$/u, "")

export const BackgroundsSchema = z
  .object({
    schema: z.literal(BACKGROUNDS_SCHEMA),
    about: z.string(),
    folder: z
      .object({ path: z.string().min(1), id: DriveId })
      .catchall(z.string()),
    rules: z.array(z.string()),
    updated: z.iso.date(),
    assets: z.array(AssetSchema),
  })
  .superRefine((index, ctx) => {
    const seen = new Set<string>()
    for (const a of index.assets) {
      const name = assetName(a)
      if (seen.has(name))
        ctx.addIssue({
          code: "custom",
          message: `${name}: two assets have this name`,
          path: ["assets"],
        })
      seen.add(name)
    }
  })

export type Backgrounds = z.infer<typeof BackgroundsSchema>

/** The index read, or every reason it can't be. */
export function parseBackgrounds(raw: unknown): Parsed<Backgrounds> {
  const parsed = BackgroundsSchema.safeParse(raw)
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        problems: parsed.error.issues.map(
          (i) => `${i.path.join(".") || "index"}: ${i.message}`
        ),
      }
}

/**
 * What an essay can name: `promo` for a clip that plays (a promo, or a
 * phone clip, fitted whole and never stretched), `pic` for a still.
 */
export type BackgroundRef = {
  readonly kind: "promo" | "pic"
  readonly name: string
}

const KINDS_OF = {
  promo: ["promo", "phone-clip"],
  pic: ["still"],
} as const satisfies Readonly<
  Record<BackgroundRef["kind"], ReadonlyArray<BackgroundAsset["kind"]>>
>

/** The asset `ref` names, or why there is none. */
export function backgroundOf(
  index: Backgrounds,
  ref: BackgroundRef
): Parsed<BackgroundAsset> {
  const kinds: ReadonlyArray<BackgroundAsset["kind"]> = KINDS_OF[ref.kind]
  const asset = index.assets.find((a) => assetName(a) === ref.name)
  if (asset === undefined)
    return {
      ok: false,
      problems: [`${ref.kind}("${ref.name}"): the backgrounds index has none`],
    }
  return kinds.includes(asset.kind)
    ? { ok: true, value: asset }
    : {
        ok: false,
        problems: [
          `${ref.kind}("${ref.name}"): it is a ${asset.kind}, not a ${kinds.join(" or ")}`,
        ],
      }
}
