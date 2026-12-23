/**
 * A guide's walk of the Android app (C2741, #2980): a journey an episode
 * writes itself, played on the phone stage (`./stage-phone`). Where an app's
 * own walk is code here (`./jobs`, `./rust-rounds`), a guide shows whichever
 * screens its words are about, once, so its journey is the episode's data
 * (`some-ui.walk-sample/phone/1`): the build it walks, the time on the
 * phone's clock, what the stand-in home answers (`routes`, read by
 * `stub-home.mjs`, not here), what the page has kept, and the steps.
 *
 * A step is one of the actions a finger does (open, tap, fill, pick a file,
 * scroll, dwell), goes to one of the app's own pages (`visit`), or asks the
 * app's own API for a sample record (`ask`). The ones that only get the app
 * ready (pairing it, say) are steps like any other: a scene names the steps it plays
 * (`record:conversation-script`'s `walk` card).
 */

import { z } from "zod"

import type { Walk } from "./run"
import { TAP_LEAD_MS } from "./run"

/** The answers a walk's sample gives a plugin's methods, as they are. */
const PluginAnswersSchema = z.record(
  z.string().min(1),
  z.record(z.string().min(1), z.unknown())
)
export type PluginAnswers = z.infer<typeof PluginAnswersSchema>

const words = z.string().min(1)

const ActionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("open") }),
  z.strictObject({
    kind: z.literal("tap"),
    target: words,
    optional: z.literal(true).optional(),
  }),
  z.strictObject({ kind: z.literal("fill"), target: words, text: z.string() }),
  z.strictObject({ kind: z.literal("scroll"), target: words }),
  z.strictObject({ kind: z.literal("pick"), target: words, file: words }),
  z.strictObject({
    kind: z.literal("ask"),
    method: z.enum(["POST", "PATCH", "PUT"]),
    path: words,
    body: z.unknown(),
  }),
  z.strictObject({ kind: z.literal("visit"), path: words }),
  z.strictObject({ kind: z.literal("dwell"), ms: z.number().int().positive() }),
])

const StepSchema = z.strictObject({
  label: words,
  action: ActionSchema,
  until: words.optional(),
  moving: z.literal(true).optional(),
  // The runner lands a tap this long before its screen: held for less, it
  // would land on the screen before that one.
  holdMs: z.number().int().min(TAP_LEAD_MS),
})

const PhoneSampleSchema = z.strictObject({
  schema: z.literal("some-ui.walk-sample/phone/1"),
  $comment: z.string().optional(),
  /** The walk's name, a slug. */
  app: z.string().regex(/^[a-z0-9][a-z0-9-]*$/u),
  /** The app's build: its folder, and the commit it was made from. */
  build: z.strictObject({
    root: words,
    commit: z.string().regex(/^[0-9a-f]{40}$/u, "a commit's 40 hex digits"),
  }),
  path: z.string().startsWith("/"),
  at: z.iso.datetime({ offset: true }),
  timezone: words,
  scheme: z.enum(["light", "dark"]).default("dark"),
  /** The stand-in home, on this machine: a real home is never asked. */
  home: z
    .url()
    .refine((at) => URL.canParse(at) && new URL(at).hostname === "127.0.0.1", {
      error: "the stand-in home is on 127.0.0.1",
    })
    .default("http://127.0.0.1:8787"),
  storage: z.record(z.string(), z.string()).default({}),
  plugins: PluginAnswersSchema.default({}),
  routes: z.record(z.string(), z.unknown()).default({}),
  /** A murmur for the microphone, this long, for a take to hold (WALK3). */
  murmurSeconds: z.number().int().positive().optional(),
  steps: z.array(StepSchema).min(1),
})
type PhoneSample = z.infer<typeof PhoneSampleSchema>

const walkOf = (s: PhoneSample): Walk => ({
  app: s.app,
  stage: {
    kind: "phone",
    root: s.build.root,
    version: s.build.commit,
    path: s.path,
    home: s.home,
    at: s.at,
    timezone: s.timezone,
    plugins: s.plugins,
    scheme: s.scheme,
  },
  storage: s.storage,
  ...(s.murmurSeconds === undefined
    ? {}
    : { microphone: { kind: "murmur" as const, seconds: s.murmurSeconds } }),
  steps: s.steps,
})

/** A guide's walk, from the journey its episode wrote. */
export const phone = { sample: PhoneSampleSchema, walk: walkOf }
