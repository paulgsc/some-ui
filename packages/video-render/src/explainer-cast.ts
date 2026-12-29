/**
 * Who says an explainer essay's lines (C2631, C2634): the cast file kept in
 * Drive, read at run time, and which of a line's takes is laid.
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

/** VoxCPM2 carries on from the clip, so it is given the clip's words as well. */
const Voxcpm2OwnerSchema = z.object({
  engine: z.literal("voxcpm2"),
  reference: ReferenceSchema.extend({
    /** What the clip says, word for word: a wrong word here is said again. */
    words: z.string().trim().min(1),
  }),
  /** The seeds a line is tried with, in order, until one is heard as written. */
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
  // VoxCPM2 carries on from the clip's last sound: a clip cut a few
  // hundredths into a word its words leave out has that word said again
  // before the lines. So the clip has to end in quiet, however short.
  voxcpm2: { rate: 48_000, quietEndLeastMs: 40 },
} as const satisfies Readonly<
  Record<
    OwnerEngine,
    { readonly rate: number; readonly quietEndLeastMs: number | null }
  >
>

/** How many places a take, as it was heard, parts from the line as written. */
export const partings = (
  said: string,
  heard: ReadonlyArray<HeardWord>
): number => aligned(said, heard).differs.length

/**
 * Which of a line's takes is laid, given each one's partings in the order it
 * was tried: the one with the fewest, the earliest where two tie. `null` with
 * no takes.
 */
export function takeLaid(tried: ReadonlyArray<number>): number | null {
  if (tried.length === 0) return null
  return tried.indexOf(Math.min(...tried))
}
