/**
 * Records a conversation essay from an agent's script (#3827), where home's
 * job (`./conversation`) records one from the record home keeps. The same
 * two stages over the same splice (`conversationCutLists`), with three
 * differences the owner chose for the Satellites essays (2026-12-09, 12-10):
 *
 * - each agent's line is said beforehand, by a voice home's speaker doesn't
 *   say (Chatterbox-Turbo, #3661), and timed by `aligned` from a hearing of
 *   it, so `--lines` holds `<turn>.wav` and `<turn>.heard.json` per line;
 * - the script names data cards and pictures on its turns: a still drawn for
 *   the episode, and the backgrounds `--backgrounds` holds, `pic` and
 *   `promo` by name (`podcast/backgrounds` on Drive and its `index.json`,
 *   `@some-ui/video-render`'s `backgroundOf`);
 * - the cast stands in every scene, framed as the scene asks
 *   (`castFraming`, #3994), floating as corner bubbles over a card or a
 *   picture (C1485), and the owner's words are tinted by the words that
 *   name a feeling.
 *
 * The record it cuts is made from the script: the owner's green light and
 * tint approval stand in for the owner's own, given before it is run.
 *
 *   pnpm --filter www record:conversation-script --episode <episode.json> --script <script.json> --takes <dir> --lines <dir> --out <dir> --stage podcast
 *   pnpm --filter www record:conversation-script --episode <episode.json> --script <script.json> --backgrounds <dir> --out <dir> --stage video [--cut landscape] --dist out/stage
 *
 * `--episode` is what the episode names of itself (`EpisodeSchema`), and
 * `--takes` the owner's takes (`<take>.m4a`, heard in
 * `<takes>/../work/<take>.heard.json`). Needs `ffmpeg` and `ffprobe`.
 */

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { assertNever } from "@some-ui/core-utils"
import type { HostCharacter } from "@some-ui/styles/brand/host"
import {
  aligned,
  backgroundOf,
  conditionTake,
  conversationCutLists,
  ConversationEventSchema,
  deliverySignal,
  measuredCallout,
  castFraming,
  CUTS,
  DEFAULT_CONDITIONING,
  framedBeats,
  framedScene,
  heardTurnTakes,
  laidPodcast,
  parseBackgrounds,
  PODCAST_POLICY,
  replayConversation,
  shownWords,
  spanWords,
  TITLE_MOST,
  turnFile,
  turnWords,
  turnWordsFile,
  wordLevels,
} from "@some-ui/video-render"
import type {
  Backgrounds,
  DeliveryWord,
  BurnIn,
  CastFraming,
  ConversationTurn,
  CutList,
  MadeTurn,
  PodcastVersion,
  Shot,
  TimedWord,
  TurnCard,
  TurnPicture,
} from "@some-ui/video-render"
import { layAudio, nodePorts, rnnoiseModel } from "@some-ui/video-render/node"
import { z } from "zod"

import { CALL_OPTIONS } from "./call-recording"
import { fail, here, jsonOr, runCommand } from "./command"
import { conversationSeries, renderConversationCuts } from "./conversation-cuts"

const { values } = parseArgs({
  options: {
    episode: { type: "string" },
    script: { type: "string" },
    takes: { type: "string" },
    lines: { type: "string" },
    backgrounds: { type: "string" },
    out: { type: "string" },
    stage: { type: "string", default: "podcast" },
    cut: { type: "string", default: "landscape" },
    /** A reaction layer over the talk scenes (prototype): `ReactionSchema`. */
    reaction: { type: "string" },
    ...CALL_OPTIONS,
  },
})

/** What one episode names of itself. */
const EpisodeSchema = z.strictObject({
  title: z.string().min(1).max(TITLE_MOST),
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

type Episode = z.infer<typeof EpisodeSchema>

const kicker = z.string().optional()
/** How far a still pushes in over its turn: 0.1 is 10%. */
const push = z.number().gt(0).max(1).optional()
const Value = z.strictObject({ value: z.string(), label: z.string() })

/** What a turn of the script shows: a data card in the script's shorthand, or a picture. */
const ScriptCardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("terminal"),
    kicker,
    title: z.string().optional(),
    lines: z.array(z.string()).min(1),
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
  /** A still of the backgrounds, by name, and its push-in, as a still's. */
  z.strictObject({
    kind: z.literal("pic"),
    name: z.string().min(1),
    push,
  }),
  /** A clip of the backgrounds, by name, that plays on while it is held. */
  z.strictObject({ kind: z.literal("promo"), name: z.string().min(1) }),
])

type ScriptCard = z.infer<typeof ScriptCardSchema>

const ChapterSchema = z.strictObject({
  chapter: z.string().min(1),
  sub: z.string().min(1),
})
const LineSchema = z.strictObject({
  n: z.number().int().nonnegative(),
  /** Tin Bird, or the agent's sparrow. */
  who: z.enum(["tb", "sp"]),
  said: z.string().min(1),
  card: ScriptCardSchema.optional(),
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
  })
  .refine((s) => s.fromMs < s.toMs, "a span ends after it starts")

const ScriptSchema = z.strictObject({
  turns: z.array(z.union([ChapterSchema, LineSchema, SpanSchema])),
})

type Turn = z.infer<typeof LineSchema> | z.infer<typeof SpanSchema>
type Chapter = {
  readonly at: string
  readonly title: string
  readonly sub: string
}

const id = (n: number): string => `t${String(n).padStart(3, "0")}`

async function readAs<T>(schema: z.ZodType<T>, file: string): Promise<T> {
  const parsed = schema.safeParse(jsonOr(await readFile(file, "utf8"), file))
  if (!parsed.success)
    fail([
      `${file} can't be read:`,
      ...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    ])
  return parsed.data
}

/** The script's turns, each chapter folded into the turn that opens it. */
async function scriptOf(file: string): Promise<{
  readonly turns: ReadonlyArray<Turn>
  readonly chapters: ReadonlyArray<Chapter>
}> {
  const turns: Array<Turn> = []
  const chapters: Array<Chapter> = []
  let open: z.infer<typeof ChapterSchema> | null = null
  for (const row of (await readAs(ScriptSchema, file)).turns) {
    if ("chapter" in row) {
      open = row
      continue
    }
    if (open !== null)
      chapters.push({ at: id(row.n), title: open.chapter, sub: open.sub })
    open = null
    turns.push(row)
  }
  const ids = turns.map((t) => id(t.n))
  const twice = ids.filter((t, i) => ids.indexOf(t) !== i)
  if (twice.length > 0) fail(twice.map((t) => `${t}: two turns have it`))
  return { turns, chapters }
}

const SPEAKERS = [
  { id: "tin", character: "tin-owlet", voice: { kind: "kokoro" } },
  { id: "sparrow", character: "tin-sparrow", voice: { kind: "kokoro" } },
  { id: "mochi", character: "mochi", voice: { kind: "owner" } },
] as const
const SPEAKER = { tb: "tin", sp: "sparrow" } as const

/**
 * The record's version: each line the agent's, each span the owner's, with
 * the words the script shows for it (`shown`) as its transcript.
 */
function versionOf(turns: ReadonlyArray<Turn>): PodcastVersion {
  const out = turns.map((t): ConversationTurn =>
    t.who === "mo"
      ? {
          id: id(t.n),
          speaker: "mochi",
          voice: "owner",
          take: t.take,
          span: { fromMs: t.fromMs, toMs: t.toMs },
          ...(t.shown === undefined ? {} : { transcript: t.shown }),
        }
      : {
          id: id(t.n),
          speaker: SPEAKER[t.who],
          voice: "kokoro",
          said: t.said,
        }
  )
  return { n: 1, speakers: [...SPEAKERS], turns: out, answers: [] }
}

const HeardSchema = z.object({
  words: z.array(
    z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })
  ),
})

/** The podcast stage: each line from its take said beforehand, each span conditioned. */
async function podcast(
  episode: Episode,
  turns: ReadonlyArray<Turn>,
  root: string
): Promise<void> {
  if (values.takes === undefined || values.lines === undefined)
    fail(["--stage podcast takes --takes and --lines"])
  const takes = here(values.takes)
  const lines = here(values.lines)
  await mkdir(join(root, "turns"), { recursive: true })
  const ports = nodePorts(root)
  const heardOf = new Map<string, ReadonlyArray<TimedWord>>()
  for (const take of episode.takes) {
    const file = join(takes, "..", "work", `${take}.heard.json`)
    heardOf.set(take, (await readAs(HeardSchema, file)).words)
  }
  for (const t of turns) {
    const tid = id(t.n)
    if (existsSync(join(root, turnWordsFile(tid)))) continue
    if (t.who !== "mo") {
      const heard = await readAs(HeardSchema, join(lines, `${tid}.heard.json`))
      await copyFile(join(lines, `${tid}.wav`), join(root, turnFile(tid)))
      const facts = await ports.probe(turnFile(tid))
      if (facts === null) fail([`${tid}: its line can't be read`])
      const a = aligned(t.said, heard.words, facts.durationMs)
      for (const d of a.differs)
        console.log(`${tid} differs: said "${d.said}" heard "${d.heard}"`)
      await writeFile(
        join(root, turnWordsFile(tid)),
        `${JSON.stringify(a.words)}\n`
      )
    } else {
      const heard = heardOf.get(t.take)
      if (heard === undefined)
        fail([`${tid}: ${t.take} isn't one of the episode's takes`])
      const work = join("cache", "condition", tid)
      await mkdir(join(root, work), { recursive: true })
      const span = { fromMs: t.fromMs, toMs: t.toMs }
      const conditioned = await conditionTake(
        ports,
        {
          file: join(takes, `${t.take}.m4a`),
          span,
          words: spanWords(heard, span),
        },
        DEFAULT_CONDITIONING,
        work,
        turnFile(tid),
        root,
        rnnoiseModel()
      )
      if (!conditioned.ok) fail(conditioned.problems)
      const facts = await ports.probe(turnFile(tid))
      if (facts === null) fail([`${tid} can't be read once conditioned`])
      const words = shownWords(
        t.shown === undefined ? {} : { shown: t.shown },
        conditioned.value.words ?? [],
        facts.durationMs
      )
      await writeFile(
        join(root, turnWordsFile(tid)),
        `${JSON.stringify(words)}\n`
      )
    }
    console.log(`made ${tid}`)
  }
  const version = versionOf(turns)
  const made = await madeTurns(root, version)
  const laid = laidPodcast(version, "kokoro", made)
  if (!laid.ok) fail(laid.problems)
  const ms = await layAudio(
    ports,
    version.turns.map((t, i) => ({
      file: turnFile(t.id),
      pad:
        i < version.turns.length - 1
          ? { kind: "after" as const, ms: PODCAST_POLICY.gapMs }
          : null,
    })),
    "podcast.wav"
  )
  await writeFile(
    join(root, "podcast.timed.json"),
    `${JSON.stringify({ ...laid.value, ms }, null, 1)}\n`
  )
  console.log(`wrote podcast.wav, ${String(ms)} ms`)
}

const WordsSchema = z.array(
  z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })
)

async function madeTurns(
  root: string,
  version: PodcastVersion
): Promise<Array<MadeTurn>> {
  const ports = nodePorts(root)
  const made: Array<MadeTurn> = []
  for (const turn of version.turns) {
    const facts = await ports.probe(turnFile(turn.id))
    if (facts === null) fail([`${turnFile(turn.id)} can't be read`])
    const words = await readAs(WordsSchema, join(root, turnWordsFile(turn.id)))
    made.push({ turn: turn.id, ms: facts.durationMs, words })
  }
  return made
}

/** Feelings on the owner's words, from the words that name one. */
const CUES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:confus|unclear)/u, "confusion"],
  [/^(?:don't|dont|idea|honestly|weakest|nonsense|guessing)$/u, "perplexed"],
  [/^hell$/u, "frustrated"],
  [/^(?:disagree|disagreed|explicitly|exactly|rejected)/u, "intuition"],
  [/^(?:dear|wait)$/u, "anxious"],
  [/^(?:why|what|how|whether)$/u, "question"],
  [/^(?:problem|wasting|mistakes|bill|billed|charged|ddos)/u, "issue"],
  [/^(?:think|guess|maybe|kind)$/u, "hesitation"],
]
const bare = (w: string): string => w.toLowerCase().replace(/[^a-z']/gu, "")

/**
 * Each owner turn's notes, by the place of each word in the record's words
 * for it (`turnWords`): a turn's `shown` words. A turn the script shows no
 * words for is left untinted, and said so: the record keeps a transcript
 * only where the words shown differ from home's hearing.
 */
function notesOf(episode: Episode, version: PodcastVersion): Array<unknown> {
  return version.turns.flatMap((t): Array<unknown> => {
    if (t.voice !== "owner") return []
    const said = turnWords(t)
    if (said === null) {
      console.log(`untinted: ${t.id} shows no words of its own`)
      return []
    }
    const words = said.flatMap((w, at) => {
      const hit = CUES.find(([re]) => re.test(bare(w)))
      return hit ? [{ at, notes: [{ emotion: hit[1], weight: 0.8 }] }] : []
    })
    return words.length === 0
      ? []
      : [
          {
            event: "notes",
            by: "agent",
            at: episode.at,
            turn: t.id,
            words,
            rules: ["cue-words"],
          },
        ]
  })
}

const DESIGNS = {
  terminal: "terminal-v2",
  "cheat-sheet": "sheet-v1",
  flow: "flow-v1",
  "stat-pair": "pair-v1",
} as const

/** A data card's params, from the script's shorthand. */
function cardOf(
  c: Exclude<ScriptCard, { kind: "still" | "pic" | "promo" }>
): BurnIn {
  switch (c.kind) {
    case "terminal": {
      let at = 0
      const lines = c.lines.map((l) => {
        const command = l.startsWith("$")
        const line = command
          ? { prompt: "$", keyword: l.slice(2), atMs: at }
          : { comment: l, atMs: at }
        at += command ? 80 * l.length + 500 : 700
        return line
      })
      return {
        kind: c.kind,
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "TERMINAL · WHAT THE AGENT RAN",
          title: c.title ?? "What the agent found",
          lines,
        },
      }
    }
    case "cheat-sheet": {
      return {
        kind: c.kind,
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "AT A GLANCE",
          title: c.title,
          rows: c.rows.map(([task, command, note]) => ({
            task,
            command,
            ...(note === undefined ? {} : { note }),
          })),
        },
      }
    }
    case "flow": {
      return {
        kind: c.kind,
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "",
          title: c.title,
          steps: c.nodes.map((label, k) => ({
            label,
            ...(k === c.stage ? { note: "this stop" } : {}),
          })),
        },
      }
    }
    case "stat-pair": {
      return {
        kind: c.kind,
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "THE NUMBERS · ROUNDED",
          title: c.title,
          stats: [
            { ...c.left, label: c.left.label.toUpperCase(), highlight: true },
            { ...c.right, label: c.right.label.toUpperCase() },
          ],
        },
      }
    }
    default: {
      return assertNever(c)
    }
  }
}

/** Each chapter's card on the turn that opens it, then each turn's own data card. */
function cardsOf(
  turns: ReadonlyArray<Turn>,
  chapters: ReadonlyArray<Chapter>
): Array<TurnCard> {
  const cards: Array<TurnCard> = chapters.map((c, i) => {
    // A flow holds five steps: the five parts around this one.
    const from = Math.max(0, Math.min(i - 1, chapters.length - 5))
    return {
      turn: c.at,
      card: {
        kind: "flow",
        design: DESIGNS.flow,
        params: {
          kicker: `PART ${String(i + 1)} OF ${String(chapters.length)}`,
          title: `${c.title}: ${c.sub}`,
          steps: chapters.slice(from, from + 5).map((d, k) => ({
            label: `${String(from + k + 1)}. ${d.title}`,
            note: from + k === i ? "now" : d.sub,
          })),
        },
      },
    }
  })
  const has = new Set(cards.map((c) => c.turn))
  for (const t of turns) {
    const c = t.card
    if (c === undefined || has.has(id(t.n))) continue
    if (c.kind === "still" || c.kind === "pic" || c.kind === "promo") continue
    cards.push({ turn: id(t.n), card: cardOf(c) })
  }
  return cards
}

/** A clip's length, in ms. */
const clipMs = (file: string): number =>
  Math.round(
    1000 *
      Number(
        execFileSync("ffprobe", [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "default=nw=1:nk=1",
          file,
        ])
          .toString()
          .trim()
      )
  )

/**
 * The pictures the script names, each by its path in a cut's folder
 * (`pictures/<file>`), and the file each is copied from.
 */
function picturesOf(
  turns: ReadonlyArray<Turn>,
  scriptDir: string,
  backgrounds: { readonly dir: string; readonly index: Backgrounds } | null
): {
  readonly pictures: Array<TurnPicture>
  readonly files: Map<string, string>
} {
  const pictures: Array<TurnPicture> = []
  const files = new Map<string, string>()
  const problems: Array<string> = []
  /** Whether `from` takes `source` in a cut's folder, which no other file holds. */
  const placed = (turn: string, source: string, from: string): boolean => {
    const taken = files.get(source)
    if (taken !== undefined && taken !== from) {
      problems.push(`${turn}: ${from} and ${taken} both go to ${source}`)
      return false
    }
    files.set(source, from)
    return true
  }
  for (const t of turns) {
    const c = t.card
    if (c === undefined) continue
    const turn = id(t.n)
    if (c.kind === "still") {
      const from = resolve(scriptDir, c.source)
      const source = `pictures/${basename(from)}`
      if (!placed(turn, source, from)) continue
      pictures.push({ turn, picture: { kind: "still", source } })
      continue
    }
    if (c.kind !== "pic" && c.kind !== "promo") continue
    if (backgrounds === null) {
      problems.push(`${turn}: ${c.kind}("${c.name}") needs --backgrounds`)
      continue
    }
    const found = backgroundOf(backgrounds.index, {
      kind: c.kind,
      name: c.name,
    })
    if (!found.ok) {
      problems.push(...found.problems.map((p) => `${turn}: ${p}`))
      continue
    }
    const asset = found.value
    const from = join(backgrounds.dir, asset.file)
    const source = `pictures/${asset.file}`
    if (!placed(turn, source, from)) continue
    pictures.push({
      turn,
      picture:
        asset.kind === "still"
          ? {
              kind: "still",
              source,
              ...(asset.content === undefined
                ? {}
                : { content: asset.content }),
            }
          : { kind: "promo", source, ms: clipMs(from) },
    })
  }
  if (problems.length > 0) fail(problems)
  return { pictures, files }
}

/** A turn's samples, mono f32 at 16 kHz, for its words' levels. */
function samplesOf(file: string): Float32Array {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
    { maxBuffer: 1 << 28 }
  )
  return new Float32Array(
    raw.buffer,
    raw.byteOffset,
    Math.floor(raw.byteLength / 4)
  )
}

const MOCHI_EMOTIONS: ReadonlySet<string> = new Set([
  "neutral",
  "curious",
  "taciturn",
  "happy",
  "perplexed",
  "anxious",
  "frustrated",
  "angry",
  "ceremonious",
  "hungry",
  "question",
  "confusion",
  "issue",
  "intuition",
  "hesitation",
])

/** Who in the cast says each kind of turn: the sparrow is neither. */
const CAST_OF = {
  mo: "mochi",
  tb: "tin-owlet",
  sp: null,
} as const satisfies Record<Turn["who"], HostCharacter | null>

/** Whether an agent's line is a question (an owner's span shows no text to tell). */
const asks = (turn: Turn): boolean =>
  turn.who !== "mo" && turn.said.trim().endsWith("?")

/**
 * The cast over one scene (#3683's sideline: Mochi left, Tin Bird right):
 * who speaks mouths its words, the other hears them, framed as `castFraming`
 * chose (C2420), each framing carrying its own words (`framedBeats`).
 */
function castOf(
  said: string,
  shot: Shot,
  turn: Turn,
  asking: boolean,
  framing: CastFraming
): Array<BurnIn> {
  const voiceInMs = shot.voiceInMs
  const ws = shot.take?.words ?? []
  const owner = turn.who === "mo"
  const levels =
    owner && ws.length > 0 && shot.take !== undefined
      ? wordLevels(samplesOf(join(said, shot.take.file)), 16000, ws)
      : []
  const words = ws.map((w, i) => ({
    startMs: w.startMs + voiceInMs,
    endMs: Math.max(w.startMs, w.endMs) + voiceInMs,
    ...(owner ? { level: Math.min(1, Math.max(0, levels[i] ?? 0)) } : {}),
    ...(owner && w.notes !== undefined
      ? { notes: w.notes.filter((n) => MOCHI_EMOTIONS.has(n.emotion)) }
      : {}),
  }))
  const hears = words.map(({ startMs, endMs }) => ({ startMs, endMs }))
  const heard = hears.length > 0 ? { hears } : {}
  const mochi = owner
    ? { speaking: true, emotion: "neutral", words, cover: "tackling-dummy" }
    : { speaking: false, emotion: asking ? "question" : "curious", ...heard }
  const tin = owner
    ? { speaking: false, emotion: "curious", ...heard }
    : turn.who === "sp"
      ? { speaking: false, emotion: "taciturn", ...heard }
      : { speaking: true, emotion: asking ? "curious" : "neutral", words }
  const seed = Number(shot.id.slice(1))
  return [
    { character: "mochi" as const, ...mochi },
    { character: "tin-owlet" as const, ...tin },
  ].map((beat, k) => ({
    kind: "host",
    design: "cast-v1",
    params: {
      seed: seed * 2 + k,
      beats: framedBeats(framing[beat.character], beat),
    },
  }))
}

/**
 * A still's slow push-in (a drawn `still` or a backgrounds `pic`), on the
 * turn whose script names it only: a turn that holds the picture on starts
 * it whole again.
 */
function pushOf(shot: Shot, turn: Turn): Partial<Pick<Shot, "overrides">> {
  const c = turn.card
  if ((c?.kind !== "still" && c?.kind !== "pic") || c.push === undefined)
    return {}
  return {
    overrides: {
      ...shot.overrides,
      motion: { kind: "push-in", amount: c.push },
    },
  }
}

/**
 * A reaction layer over every talk scene (prototype, two-phones-one-home
 * snips): the design, how many listeners a full house is, when each owner
 * word was said in the recording (by turn, word for word with the turn's
 * words), and the comments: a listener panel's quotes, and measured
 * call-outs whose words the signal itself gives. Times are ms into a turn.
 */
const ReactionSchema = z.strictObject({
  design: z.enum(["arena-v1", "stream-v1", "curve-v1"]),
  house: z.number().int().min(20).max(400),
  said: z.record(
    z.string(),
    z.array(
      z.object({
        startMs: z.number(),
        endMs: z.number(),
        /** Which run of the recording the word is in, where a turn joins several. */
        run: z.number().int().nonnegative().optional(),
      })
    )
  ),
  comments: z.array(
    z.strictObject({
      turn: z.string(),
      atMs: z.number().nonnegative(),
      holdMs: z.number().int().min(1500).max(12000),
      by: z.enum(["engineer", "lay", "measured"]),
      /** A panel quote; a measured call-out is worded from the signal. */
      text: z.string().optional(),
    })
  ),
})

/** Each talk scene's reaction burn-in, from one signal over the turns. */
function reactionsOf(
  file: string,
  list: CutList,
  turnOf: ReadonlyMap<string, Turn>
): Map<string, BurnIn> {
  const r = ReactionSchema.parse(JSON.parse(readFileSync(file, "utf8")))
  const saidOf = new Map(Object.entries(r.said))
  const starts = new Map<string, number>()
  const words: Array<DeliveryWord> = []
  let at = 0
  for (const shot of list.shots) {
    const turn = turnOf.get(shot.id)
    if (turn === undefined) continue
    starts.set(shot.id, at)
    const said = saidOf.get(shot.id) ?? []
    for (const [i, w] of (shot.take?.words ?? []).entries()) {
      const s = said.at(i)
      words.push({
        text: w.text,
        startMs: at + shot.voiceInMs + w.startMs,
        endMs: at + shot.voiceInMs + w.endMs,
        owner: turn.who === "mo",
        run: starts.size * 100 + (s?.run ?? 0),
        ...(s === undefined
          ? {}
          : { said: { startMs: s.startMs, endMs: s.endMs } }),
      })
    }
    at += shot.durationMs
  }
  const signal = deliverySignal(words, at)
  const comments = r.comments.map((c) => {
    const ms = (starts.get(c.turn) ?? 0) + c.atMs
    const m = signal.measures.at(Math.floor(ms / signal.stepMs))
    const text =
      c.by === "measured" && m !== undefined
        ? measuredCallout(m)
        : (c.text ?? "")
    return { atMs: ms, holdMs: c.holdMs, text, by: c.by }
  })
  console.log(
    `reaction: ${JSON.stringify({ retention: signal.retention, comments })}`
  )
  return new Map(
    [...starts].map(([id, fromMs]) => [
      id,
      {
        kind: "reaction",
        design: r.design,
        params: {
          fromMs,
          stepMs: signal.stepMs,
          retention: signal.retention,
          house: r.house,
          comments,
        },
      },
    ])
  )
}

async function video(
  episode: Episode,
  turns: ReadonlyArray<Turn>,
  chapters: ReadonlyArray<Chapter>,
  root: string
): Promise<void> {
  const cut = CUTS.find((c) => c === values.cut)
  if (cut === undefined)
    fail([`--cut ${String(values.cut)}: a cut is ${CUTS.join(" or ")}`])
  const version = versionOf(turns)
  const made = await madeTurns(root, version)
  const timed = z
    .object({ ms: z.number() })
    .parse(JSON.parse(await readFile(join(root, "podcast.timed.json"), "utf8")))
  const { at } = episode
  const tint =
    episode.takes.length === 0
      ? []
      : [
          {
            event: "offer",
            by: "agent",
            at,
            offer: {
              preview: "tint",
              about: "Which words carry a feeling",
              recommended: "cue-words",
              variants: [
                {
                  variant: "cue-words",
                  title: "Cue words",
                  callouts: ["A word that names a feeling tints it"],
                  rule: "cue-words",
                },
                {
                  variant: "none",
                  title: "None",
                  callouts: ["No tints"],
                  rule: "none",
                },
              ],
            },
          },
          {
            event: "approve",
            by: "owner",
            at,
            preview: "tint",
            chose: { kind: "variant", variant: "cue-words" },
          },
        ]
  const events = [
    { event: "topic", by: "owner", at, topic: { said: episode.topic } },
    ...episode.takes.map((take) => ({ event: "point", by: "owner", at, take })),
    { event: "version", by: "agent", at, version },
    {
      event: "heard",
      by: "home",
      at,
      version: 1,
      ms: Math.max(1, Math.round(timed.ms)),
    },
    { event: "green-light", by: "owner", at, version: 1 },
    ...tint,
    ...notesOf(episode, version),
  ]
  const record = z.array(ConversationEventSchema).safeParse(events)
  if (!record.success)
    fail([
      "the record made from the script is refused:",
      ...record.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    ])
  const replayed = replayConversation(record.data)
  if (!replayed.ok)
    fail([`the record is refused: ${JSON.stringify(replayed.refusal)}`])
  const backgrounds =
    values.backgrounds === undefined
      ? null
      : {
          dir: here(values.backgrounds),
          index: await (async (): Promise<Backgrounds> => {
            const file = join(here(values.backgrounds ?? "."), "index.json")
            const parsed = parseBackgrounds(
              jsonOr(await readFile(file, "utf8"), file)
            )
            if (!parsed.ok) fail([`${file}:`, ...parsed.problems])
            return parsed.value
          })(),
        }
  const { pictures, files } = picturesOf(
    turns,
    dirname(here(values.script ?? ".")),
    backgrounds
  )
  const cuts = conversationCutLists({
    state: replayed.state,
    title: episode.title,
    series: {
      portrait: await conversationSeries("portrait"),
      landscape: await conversationSeries("landscape"),
    },
    heard: heardTurnTakes(made),
    cards: cardsOf(turns, chapters),
    pictures,
    stamp: { sources: episode.sources, date: episode.date },
  })
  if (!cuts.ok) fail(["It can't be cut:", ...cuts.problems])
  for (const line of cuts.value.unplaced) console.log(`untinted: ${line}`)
  await writeFile(join(root, "chapters.json"), `${JSON.stringify(chapters)}\n`)
  const turnOf = new Map(turns.map((t) => [id(t.n), t]))
  const list = cuts.value.cuts[cut]
  const scenes = list.shots.map((shot) => {
    const turn = turnOf.get(shot.id)
    return { shot, turn, asking: turn !== undefined && asks(turn) }
  })
  const framings = castFraming(
    scenes.map(({ shot, turn, asking }) =>
      framedScene(shot, turn === undefined ? null : CAST_OF[turn.who], asking)
    )
  )
  const reactions =
    values.reaction === undefined
      ? new Map<string, BurnIn>()
      : reactionsOf(here(values.reaction), list, turnOf)
  const cast: CutList = {
    ...list,
    shots: scenes.map(({ shot, turn, asking }, i) => {
      if (turn === undefined) return shot
      const reaction = reactions.get(shot.id)
      return {
        ...shot,
        ...pushOf(shot, turn),
        burnIns: [
          ...shot.burnIns,
          ...castOf(root, shot, turn, asking, framings[i]),
          ...(reaction === undefined || shot.layout !== "sideline-talk"
            ? []
            : [reaction]),
        ],
      }
    }),
  }
  await renderConversationCuts({
    root,
    said: root,
    turns: version.turns.map((t) => t.id),
    title: episode.title,
    cuts: [[cut, cast]],
    pictures: files,
    values,
  })
}

async function main(): Promise<void> {
  if (values.episode === undefined || values.script === undefined)
    fail([
      "usage: record:conversation-script --episode <episode.json> --script <script.json> --out <dir> --stage podcast|video",
    ])
  const episode = await readAs(EpisodeSchema, here(values.episode))
  const { turns, chapters } = await scriptOf(here(values.script))
  const root = here(values.out ?? "out/conversation-script")
  await mkdir(root, { recursive: true })
  if (values.stage === "podcast") await podcast(episode, turns, root)
  else if (values.stage === "video") await video(episode, turns, chapters, root)
  else fail([`--stage ${String(values.stage)}: a stage is podcast or video`])
}

await runCommand(main)
