/**
 * Who says an explainer essay's lines (C2631, C2634): the cast file kept in
 * Drive, read at run time, and how far a take of a line is from its words.
 *
 * - **The engine is a closed set.** Each one is a case of the owner's voice
 *   that holds everything it needs and nothing another does, so an engine
 *   with a new need is a new case here, never a flag.
 * - **The voice is data.** The clip, its words, its seeds and its settings are
 *   in the cast; the repo names none of them. What is the same whatever clip
 *   is copied (the rate it is cut at, the quiet it ends in) is
 *   `OWNER_ENGINES`' here.
 * - **`podcast.cast/1` still reads,** as a cast whose owner is Chatterbox's.
 */

import { z } from "zod"

import { aligned } from "./aligned"
import type { HeardWord } from "./heard"

/** The span of one of the owner's takes that their voice is copied from. */
const ReferenceSchema = z.object({
  driveId: z.string().min(1),
  startSeconds: z.number().nonnegative(),
  seconds: z.number().positive(),
})

const ChatterboxOwnerSchema = z.object({
  engine: z.literal("chatterbox"),
  reference: ReferenceSchema,
})

const Voxcpm2OwnerSchema = z.object({
  engine: z.literal("voxcpm2"),
  reference: ReferenceSchema.extend({
    /** What the clip says, word for word: a wrong word here is said again. */
    words: z.string().trim().min(1),
  }),
  /** Tried in order. */
  seeds: z
    .array(z.number().int().nonnegative())
    .min(1)
    .refine((seeds) => new Set(seeds).size === seeds.length, {
      error: "a seed is named twice",
    }),
  /** How closely it holds to the clip and the words (`cfg_value`). */
  guidance: z.number().positive(),
  /** Steps the sound is refined in (`inference_timesteps`). */
  steps: z.number().int().positive(),
})

const GuideSchema = z.object({
  engine: z.literal("chatterbox"),
  voice: z.literal("stock"),
})

export const ExplainerCastSchema = z.discriminatedUnion("schema", [
  z.object({
    schema: z.literal("podcast.cast/1"),
    guide: GuideSchema,
    owner: ChatterboxOwnerSchema,
  }),
  z.object({
    schema: z.literal("podcast.cast/2"),
    guide: GuideSchema,
    owner: z.discriminatedUnion("engine", [
      ChatterboxOwnerSchema,
      Voxcpm2OwnerSchema,
    ]),
  }),
])

type OwnerEngine = z.infer<typeof ExplainerCastSchema>["owner"]["engine"]

/** What each engine asks of any clip it copies. */
export const OWNER_ENGINES = {
  chatterbox: { rate: 24_000, quietEndLeastMs: null },
  // It carries on from the clip's last sound, so a word cut there is said again.
  voxcpm2: { rate: 48_000, quietEndLeastMs: 40 },
} as const satisfies Readonly<
  Record<
    OwnerEngine,
    { readonly rate: number; readonly quietEndLeastMs: number | null }
  >
>

const countWords = (text: string): number =>
  text.split(/\s+/u).filter((w) => w !== "").length

/**
 * How far a take, as it was heard, is from the line as written: the words
 * missed and the words added, together. Words and not stretches, since a take
 * that stops early is one long stretch.
 */
export const wordsOff = (
  said: string,
  heard: ReadonlyArray<HeardWord>
): number =>
  aligned(said, heard).differs.reduce(
    (n, d) => n + countWords(d.said) + countWords(d.heard),
    0
  )
