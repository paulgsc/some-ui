/**
 * A conversation's podcast (HOST13 #3555, folded into PDG2 d2 #3599): what
 * home's job makes of a podcast version before any picture, as a plan the
 * recorder carries out and the transcript it lays from what it made.
 *
 * - **The plan** (`podcastPlan`): each turn's file, `turns/<turn>.wav`: an
 *   agent's line said in the job's line voice (`LINE_VOICES`), or a span of
 *   the owner's take conditioned (`conditionTake`, HOST12 and HISS1).
 * - **The laid podcast** (`laidPodcast`): the turns end to end, a gap
 *   between each, and each word on the podcast's clock with who says it:
 *   the speaker-timed transcript Studio fetches, and whose length is the
 *   record's `heard`.
 * - **The video's turns** (`heardTurnTakes`): after the green light, the same
 *   turn files are what the splice (`./conversation-cut`) plays, so the
 *   video says exactly what the owner heard and green-lit.
 *
 * It is pure; `apps/www/tests/record/conversation.ts` does the saying, the
 * conditioning and the laying.
 */

import { z } from "zod"

import { aligned } from "./aligned"
import { CONVERSATION_FEEDS, ownerSpans } from "./conversation"
import type {
  Conditioning,
  ConversationSpeaker,
  PodcastVersion,
  Span,
} from "./conversation"
import type { HeardTurnTake } from "./conversation-cut"
import type { Parsed, TimedWord } from "./cut-list"
import { TimedWordSchema } from "./cut-list"
import { joinedHyphens } from "./heard"
import { SENTENCE_END } from "./speaker"
import type { KokoroVoice } from "./voices"

/**
 * The speaker an agent's lines are said by, a closed choice of the job's: home's
 * Kokoro, or Chatterbox-Turbo, the owner's choice for Tin Bird (2026-12-05,
 * #3661), pinned as the bake-off pinned it. Home's speaker serves Kokoro
 * today; a job asked for Chatterbox is refused by name until home's speaker
 * takes it as a member (#3661), never said in Kokoro instead.
 */
export const LINE_VOICES = ["kokoro", "chatterbox-turbo"] as const
export type LineVoice = (typeof LINE_VOICES)[number]

/** The stages of home's conversation job: the podcast, then the video. */
export const RENDER_STAGES = ["podcast", "video"] as const
export type RenderStage = (typeof RENDER_STAGES)[number]

/**
 * What home hands the conversation job for one stage (`--record-file`):
 * the stage, the line voice, the feed the topic names, the version to say
 * or cut, the video's key once green-lit, and the record as home keeps it.
 */
export const ConversationJobSchema = z.strictObject({
  stage: z.enum(RENDER_STAGES),
  voice: z.enum(LINE_VOICES),
  feed: z.enum(CONVERSATION_FEEDS),
  version: z.number().int().min(1),
  key: z.string().min(1).optional(),
  record: z.unknown(),
})

export type ConversationJob = z.infer<typeof ConversationJobSchema>

/** How each line voice is pinned (#3661's bake-off). */
export const LINE_VOICE_RECIPES = {
  kokoro: { model: "kokoro" },
  "chatterbox-turbo": {
    model: "chatterbox-turbo",
    git: "ab55923",
    weights: "749d1c1",
    seed: 0,
  },
} as const satisfies Readonly<
  Record<LineVoice, { readonly model: string } & Record<string, unknown>>
>

/**
 * How a podcast is laid. Policy, moved with the story (C771): the voice a
 * Kokoro speaker that names none is said in (the owner's pick for Playoff
 * Delta, #3598), and the silence between turns.
 */
export const PODCAST_POLICY = {
  kokoroVoice: "af_heart" satisfies KokoroVoice,
  gapMs: 350,
} as const

/** The folder each turn's audio and words are kept in, in the version's folder. */
export const TURNS_DIR = "turns"

/** A turn's audio file, and its words beside it. */
export const turnFile = (turn: string): string => `${TURNS_DIR}/${turn}.wav`
export const turnWordsFile = (turn: string): string =>
  `${TURNS_DIR}/${turn}.words.json`

/** An agent's line to say: into `file`, in `voice`. */
export type PodcastLine = {
  readonly turn: string
  readonly file: string
  readonly said: string
  readonly voice: KokoroVoice
}

/** A span of the owner's take to condition into `file`. */
export type PodcastSpan = {
  readonly turn: string
  readonly file: string
  readonly take: string
  readonly span?: Span
  readonly conditioning?: Conditioning
  /** The words shown for it where home's transcript has them wrong (a `corrected` answer). */
  readonly shown?: string
}

export type PodcastPlan = {
  readonly lines: ReadonlyArray<PodcastLine>
  readonly spans: ReadonlyArray<PodcastSpan>
}

/** A Kokoro speaker's voice: its own, or the policy's. */
const kokoroVoiceOf = (speaker: ConversationSpeaker | undefined): KokoroVoice =>
  speaker?.voice.kind === "kokoro" && speaker.voice.id !== undefined
    ? speaker.voice.id
    : PODCAST_POLICY.kokoroVoice

/**
 * What the job makes of `version` in `voice`: each line to say and each span
 * to condition, a file per turn; or why it can't, a line voice home's speaker
 * doesn't serve yet.
 */
export function podcastPlan(
  version: PodcastVersion,
  voice: LineVoice
): Parsed<PodcastPlan> {
  if (voice !== "kokoro")
    return {
      ok: false,
      problems: [
        `the lines are asked in ${voice}, and home's speaker says only kokoro until it takes ${voice} (#3661)`,
      ],
    }
  const speakerOf = new Map(version.speakers.map((s) => [s.id, s]))
  const lines = version.turns.flatMap((t) =>
    t.voice === "kokoro"
      ? [
          {
            turn: t.id,
            file: turnFile(t.id),
            said: t.said,
            voice: kokoroVoiceOf(speakerOf.get(t.speaker)),
          },
        ]
      : []
  )
  const shownOf = new Map(
    version.turns.flatMap((t) =>
      t.voice === "owner" && t.transcript !== undefined
        ? [[t.id, t.transcript] as const]
        : []
    )
  )
  const spans = ownerSpans(version).map((s) => {
    const shown = shownOf.get(s.turn)
    return {
      ...s,
      file: turnFile(s.turn),
      ...(shown === undefined ? {} : { shown }),
    }
  })
  return { ok: true, value: { lines, spans } }
}

/**
 * A conditioned turn's words as shown: its corrected words (`shown`) timed
 * from what home heard (`aligned`), so a caption says what the owner
 * corrected it to; else what home heard, as conditioned.
 */
export const shownWords = (
  span: Pick<PodcastSpan, "shown">,
  heard: ReadonlyArray<TimedWord>,
  ms: number
): ReadonlyArray<TimedWord> =>
  span.shown === undefined ? heard : aligned(span.shown, heard, ms).words

/** One turn as made: its audio's exact length in ms, and its words in whole ms into it. */
export type MadeTurn = {
  readonly turn: string
  readonly ms: number
  readonly words: ReadonlyArray<TimedWord>
}

/** The speaker-timed transcript's schema, as home serves it to Studio. */
export const PODCAST_TIMED_SCHEMA = "some-ui.podcast-timed/1"

/** One turn of the laid podcast: who says it, when, and its words on the podcast's clock. */
export const LaidTurnSchema = z.strictObject({
  turn: z.string().min(1),
  speaker: z.string().min(1),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  words: z.array(TimedWordSchema),
})

export const PodcastTimedSchema = z.strictObject({
  schema: z.literal(PODCAST_TIMED_SCHEMA),
  version: z.number().int().min(1),
  ms: z.number().int().positive(),
  /** Which speaker said the agent's lines, as pinned (`LINE_VOICE_RECIPES`): the credits name it. */
  said: z.strictObject({
    model: z.enum(LINE_VOICES),
    git: z.string().optional(),
    weights: z.string().optional(),
    seed: z.number().int().optional(),
  }),
  turns: z.array(LaidTurnSchema).min(1),
})

export type PodcastTimed = z.infer<typeof PodcastTimedSchema>

/** The silence before each turn that asks for its own, by turn: a script's `rest`. */
export type Rests = ReadonlyMap<string, number>

/** The silence before `turn`: its own rest, or `PODCAST_POLICY.gapMs`. */
export const silenceBefore = (turn: string, rests: Rests): number =>
  rests.get(turn) ?? PODCAST_POLICY.gapMs

/**
 * The turns laid end to end in the version's order, the silence
 * `silenceBefore` gives between each: the transcript home serves, and the podcast's length; or
 * which turns weren't made.
 */
export function laidPodcast(
  version: PodcastVersion,
  voice: LineVoice,
  made: ReadonlyArray<MadeTurn>,
  rests: Rests = new Map()
): Parsed<PodcastTimed> {
  const madeOf = new Map(made.map((m) => [m.turn, m]))
  const missing = version.turns.filter((t) => !madeOf.has(t.id))
  if (missing.length > 0)
    return {
      ok: false,
      problems: missing.map((t) => `${t.id}: its audio wasn't made`),
    }
  // Each turn's exact length, as ffmpeg lays them; an end is floored, so
  // nothing runs past the laid audio.
  let at = 0
  const turns = version.turns.flatMap((t, i) => {
    const m = madeOf.get(t.id)
    if (m === undefined) return []
    at += i === 0 ? 0 : silenceBefore(t.id, rests)
    const startMs = Math.round(at)
    at += m.ms
    return [
      {
        turn: t.id,
        speaker: t.speaker,
        startMs,
        endMs: Math.floor(at),
        words: m.words.map((w) => ({
          ...w,
          startMs: startMs + w.startMs,
          endMs: startMs + w.endMs,
        })),
      },
    ]
  })
  return {
    ok: true,
    value: {
      schema: PODCAST_TIMED_SCHEMA,
      version: version.n,
      ms: Math.floor(at),
      said: LINE_VOICE_RECIPES[voice],
      turns,
    },
  }
}

/**
 * The turns as the splice plays them: each turn's own file, whole, its words
 * in ms into it, a hyphenated word the hearing split joined back
 * (`joinedHyphens`).
 */
export const heardTurnTakes = (
  made: ReadonlyArray<MadeTurn>
): ReadonlyArray<HeardTurnTake> =>
  made.map((m) => ({
    turn: m.turn,
    file: turnFile(m.turn),
    inMs: 0,
    outMs: Math.floor(m.ms),
    words: joinedHyphens(m.words),
  }))

/**
 * The most characters an episode's title runs, as other titles here do
 * (`OfferSchema`'s): its thumbnail draws it large. Policy (C771).
 */
export const TITLE_MOST = 60

/**
 * An episode's title from its topic, in the owner's words: the topic's first
 * sentence, cut on a word to `TITLE_MOST` characters, never inside one.
 */
export function episodeTitle(topic: string): string {
  const said = topic.trim()
  const flat = (said.split(SENTENCE_END)[0] ?? said).replace(/\s+/gu, " ")
  const chars = Array.from(flat)
  if (chars.length <= TITLE_MOST) return flat
  const cut = chars.slice(0, TITLE_MOST - 1).join("")
  const space = cut.lastIndexOf(" ")
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/u, "")}…`
}
