/**
 * What a conversation essay's script and episode files hold (#3827): the
 * shapes `record:conversation-script` records from and `record:explainer`
 * voices from, read once here so both read the same files the same way.
 */

import { readFile } from "node:fs/promises"
import { GENRES } from "@some-ui/styles/brand/genres"
import { PODCAST_POLICY, TITLE_MOST } from "@some-ui/video-render"
import { z } from "zod"

import { fail, jsonOr } from "./command"

/** What one episode names of itself. */
export const EpisodeSchema = z.strictObject({
  title: z.string().min(1).max(TITLE_MOST),
  /** What it is about, as a feed: a sports episode has a cover for the owner's own takes (C1674). A filmed essay isn't made from a conversation script. */
  genre: z.enum(GENRES).exclude(["something-cool"]).default("cards-essay"),
  /** The topic, in the owner's words, as the record keeps it. */
  topic: z.string().min(1),
  /** The commits its cards were checked against: `owner/repo@sha`. */
  sources: z.array(z.string().regex(/^[\w.-]+\/[\w.-]+@[0-9a-f]{7,40}$/u)),
  date: z.iso.date(),
  /** When the record's events are dated. */
  at: z.iso.datetime(),
  /** The owner's takes, by name, in the order they were given. */
  takes: z.array(z.string().regex(/^[\w-]+$/u)),
})

export type Episode = z.infer<typeof EpisodeSchema>

/** A line's or a take's hearing: its words, timed into it. */
export const HeardSchema = z.object({
  words: z.array(
    z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })
  ),
})

const kicker = z.string().optional()
/** How far a still pushes in over its turn: 0.1 is 10%. */
const push = z.number().gt(0).max(1).optional()
/** The longest key phrase, in characters: past it, it is a sentence to read. Policy (C771). */
const KEY_MOST = 70
/**
 * Where whoever says the line points, each way from 0 to 1 across the frame,
 * at what is on screen, its own or held on (C2967); on the word `on`, or the
 * line's first.
 */
const point = z
  .strictObject({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    on: z.string().trim().min(1).optional(),
  })
  .optional()
const Value = z.strictObject({ value: z.string(), label: z.string() })

/** What a turn of the script shows: a data card in the script's shorthand, or a picture. */
const ScriptCardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("terminal"),
    kicker,
    title: z.string().optional(),
    lines: z.array(z.string()).min(1),
  }),
  /**
   * A live log (#2980, the owner's pick): a real capture, by its path from
   * the script, shown as it printed in the terminal burn-in's `terminal-v3`.
   * The lines holding `keep` are drawn in the key colour; `from` and `to`
   * pick the capture's lines, counted from 1; `speed` plays it faster.
   */
  z.strictObject({
    kind: z.literal("log"),
    kicker,
    title: z.string(),
    bar: z.string().optional(),
    source: z.string().min(1),
    command: z.string().optional(),
    keep: z.string().min(1).optional(),
    from: z.number().int().positive().optional(),
    to: z.number().int().positive().optional(),
    speed: z.number().positive().optional(),
  }),
  /**
   * A key phrase or statement in the middle of the screen (C2966): what the
   * guide's line comes down to, in as few words as say it.
   */
  z.strictObject({
    kind: z.literal("key"),
    kicker,
    words: z.string().trim().min(1).max(KEY_MOST),
    note: z.string().optional(),
  }),
  z.strictObject({
    kind: z.literal("cheat-sheet"),
    kicker,
    title: z.string(),
    rows: z
      .array(
        z.union([
          z.tuple([z.string(), z.string()]),
          z.tuple([z.string(), z.string(), z.string()]),
        ])
      )
      .min(1),
  }),
  /**
   * The pause card (#2980, the owner's pick): the steps the listener pauses
   * to take, each on its device, with what its command does and doesn't,
   * under what they assume the listener's machine has. Drawn as the
   * cheat-sheet burn-in's `sheet-v2`.
   */
  z.strictObject({
    kind: z.literal("pause"),
    kicker,
    title: z.string(),
    assumes: z.string().optional(),
    steps: z
      .array(
        z.strictObject({
          on: z.enum(["laptop", "phone"]).optional(),
          task: z.string(),
          command: z.string(),
          does: z.string().optional(),
          doesnt: z.string().optional(),
        })
      )
      .min(1),
  }),
  z.strictObject({
    kind: z.literal("flow"),
    kicker,
    title: z.string(),
    nodes: z.array(z.string()).min(1),
    /** The node this turn is at, from 0. */
    stage: z.number().int().nonnegative().optional(),
  }),
  z.strictObject({
    kind: z.literal("stat-pair"),
    kicker,
    title: z.string(),
    left: Value,
    right: Value,
  }),
  /**
   * A still drawn for this episode, by its path from the script, and how far
   * it slowly pushes in over its turn (0.1 is 10%), where a term is defined.
   */
  z.strictObject({
    kind: z.literal("still"),
    source: z.string().min(1),
    push,
  }),
  /**
   * A clip drawn for this episode, by its path from the script (C2745): it
   * plays once, on through the turns that hold it, then holds its last frame.
   * What a still is to `pic`, this is to `promo`.
   */
  z.strictObject({
    kind: z.literal("clip"),
    source: z.string().regex(/\.mp4$/u, "an .mp4"),
  }),
  /** A still of the backgrounds, by name, and its push-in, as a still's. */
  z.strictObject({
    kind: z.literal("pic"),
    name: z.string().min(1),
    push,
  }),
  /**
   * The app itself, walked (C2742, #2980): a folder `motion walk` made, by
   * its path from the script, and the steps of it to play, from 1, both ends
   * kept. Beside it, which build or part it is, what is shown, and the taps
   * that reach it from the app's front screen, each as its step's label.
   */
  z.strictObject({
    kind: z.literal("walk"),
    source: z.string().min(1),
    steps: z
      .tuple([z.number().int().min(1), z.number().int().min(1)])
      .refine(([first, last]) => first <= last, {
        error: "its first step comes before its last",
      })
      .optional(),
    // Each on one line beside the phone, so none reaches the captions.
    kicker: z.string().min(1).max(60),
    title: z.string().min(1).max(32),
    way: z.array(z.string().min(1).max(50)).max(6),
  }),
  /** A clip of the backgrounds, by name, that plays on while it is held. */
  z.strictObject({ kind: z.literal("promo"), name: z.string().min(1) }),
])

export type ScriptCard = z.infer<typeof ScriptCardSchema>

const ChapterSchema = z.strictObject({
  chapter: z.string().min(1),
  sub: z.string().min(1),
})
const LineSchema = z.strictObject({
  n: z.number().int().nonnegative(),
  /** Tin Bird, or the agent's sparrow. */
  who: z.enum(["tb", "sp"]),
  said: z.string().min(1),
  /**
   * The silence before the line, in ms, where a new idea or a picture needs
   * longer than the usual gap (C2744); the first line has none. In a
   * video the line's scene is up for all of it but the scene before's tail.
   */
  rest: z.number().int().min(PODCAST_POLICY.gapMs).max(3_000).optional(),
  card: ScriptCardSchema.optional(),
  point,
})
const SpanSchema = z
  .strictObject({
    n: z.number().int().nonnegative(),
    /** Mochi, the owner: a span of one of their takes. */
    who: z.literal("mo"),
    take: z.string().regex(/^[\w-]+$/u),
    fromMs: z.number().int().nonnegative(),
    toMs: z.number().int().positive(),
    /** The words shown, where the hearing's spelling differs. */
    shown: z.string().min(1).optional(),
    card: ScriptCardSchema.optional(),
    point,
  })
  .refine((s) => s.fromMs < s.toMs, "a span ends after it starts")

export const ScriptSchema = z.strictObject({
  turns: z.array(z.union([ChapterSchema, LineSchema, SpanSchema])),
})

export type Turn = z.infer<typeof LineSchema> | z.infer<typeof SpanSchema>
export type { OpenedChapter as Chapter } from "@some-ui/video-render"

export { lineId as id } from "@some-ui/video-render"

export async function readAs<T>(
  schema: z.ZodType<T>,
  file: string
): Promise<T> {
  const parsed = schema.safeParse(jsonOr(await readFile(file, "utf8"), file))
  if (!parsed.success)
    fail([
      `${file} can't be read:`,
      ...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    ])
  return parsed.data
}
