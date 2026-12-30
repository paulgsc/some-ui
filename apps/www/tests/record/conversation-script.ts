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
 * - the cast is on screen for a reason (`castReasons`, C2966): each one's
 *   first line, an exchange between the two, or a place in what is shown that
 *   the script has them point at; otherwise the card has the screen. Tin Bird
 *   has no captions (C2965), only a subtitle file beside the video, and the
 *   owner's words are tinted by the words that name a feeling.
 *
 * With `--guide` (#2980), the script is an explainer's: its sparrow line is
 * the copy of the owner's voice, so Mochi says it, and the podcast stage makes
 * it as it makes their recordings.
 *
 * The record it cuts is made from the script: the owner's green light and
 * tint approval stand in for the owner's own, given before it is run.
 *
 *   pnpm --filter www record:conversation-script --episode <episode.json> --script <script.json> --takes <dir> --lines <dir> --out <dir> --review <review.json> --stage podcast [--guide]
 *   pnpm --filter www record:conversation-script --episode <episode.json> --script <script.json> --backgrounds <dir> --out <dir> --stage video [--cut landscape] [--guide] --dist out/stage
 *
 * The podcast stage takes the script's review (`review:essay`), and lays
 * nothing without one that clears it (C2986).
 *
 * `--episode` is what the episode names of itself (`EpisodeSchema`), and
 * `--takes` the owner's takes (`<take>.m4a`, heard in
 * `<takes>/../work/<take>.heard.json`). The video stage leaves `<cut>.mp4` and
 * `<cut>.srt`, every voice's words for a viewer who turns subtitles on. Needs `ffmpeg` and `ffprobe`.
 */

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"
import {
  logLineProblem,
  MOST_LOG_LINES,
  pointFrom,
  pointTilts,
  subtitles,
} from "@some-ui/burn-ins"
import { assertNever } from "@some-ui/core-utils"
import type { HostCharacter } from "@some-ui/styles/brand/host"
import {
  aligned,
  asks,
  backgroundOf,
  bareVoiceProblems,
  CAPTIONED,
  captureLines,
  castReasons,
  chapterSteps,
  conditionTake,
  conversationCutLists,
  ConversationEventSchema,
  castDuring,
  castFramings,
  castRhythm,
  CUT_FRAMES,
  CUT_LAYOUTS,
  CUTS,
  DEFAULT_CONDITIONING,
  framesOf,
  paceOf,
  foldChapters,
  heardTurnTakes,
  isCasts,
  journeySteps,
  laidPodcast,
  linesInVideo,
  movesFor,
  parseBackgrounds,
  pngSize,
  POINTED_LAYOUT,
  pointedWord,
  replayConversation,
  SAID_BY,
  shownWords,
  silenceBefore,
  spanWords,
  stageScript,
  turnFile,
  turnWords,
  turnWordsFile,
  unsaidPoint,
  voiceOfLine,
  WalkFileSchema,
  walkPictureProblem,
  walkSlice,
  wayIn,
  wordLevels,
} from "@some-ui/video-render"
import type {
  Backgrounds,
  BurnIn,
  CastFraming,
  CastReason,
  ConversationTurn,
  CutList,
  MadeTurn,
  PodcastVersion,
  Rests,
  Shot,
  StagedScript,
  TimedWord,
  TurnCard,
  TurnPicture,
} from "@some-ui/video-render"
import {
  layAudio,
  levelTurn,
  nodePorts,
  rnnoiseModel,
} from "@some-ui/video-render/node"
import { z } from "zod"

import { CALL_OPTIONS } from "./call-recording"
import {
  commandProgress,
  fail,
  here,
  jsonOr,
  runCommand,
  sayingWhere,
} from "./command"
import { conversationSeries, renderConversationCuts } from "./conversation-cuts"
import {
  EpisodeSchema,
  HeardSchema,
  id,
  readAs,
  ScriptSchema,
} from "./conversation-script-schema"
import type {
  Chapter,
  Episode,
  ScriptCard,
  Turn,
} from "./conversation-script-schema"
import { reviewed } from "./review-gate"

const { values } = parseArgs({
  options: {
    episode: { type: "string" },
    script: { type: "string" },
    takes: { type: "string" },
    lines: { type: "string" },
    review: { type: "string" },
    backgrounds: { type: "string" },
    out: { type: "string" },
    stage: { type: "string", default: "podcast" },
    cut: { type: "string", default: "landscape" },
    /** An explainer's script (#2980): its `sp` lines are the copy of the owner's voice. */
    guide: { type: "boolean", default: false },
    /** A reaction layer over the talk scenes (prototype): `ReactionSchema`. */
    reaction: { type: "string" },
    ...CALL_OPTIONS,
  },
})

/** The script's turns, each chapter folded into the turn that opens it. */
async function scriptOf(file: string): Promise<{
  readonly turns: ReadonlyArray<Turn>
  readonly chapters: ReadonlyArray<Chapter>
}> {
  const { turns, chapters } = foldChapters<Turn>(
    (await readAs(ScriptSchema, file)).turns
  )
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
 * An explainer's speakers: its `sp` lines are said by the copy of the
 * owner's voice (`record:explainer`'s cast), so they are Mochi's too. The
 * owner's own takes are Mochi's in another role, only because a record has
 * each cast member in each role once: how they are drawn is `castDuring`'s.
 */
const GUIDE_SPEAKERS = [
  SPEAKERS[0],
  { id: "sparrow", character: "mochi", voice: { kind: "kokoro" } },
  { ...SPEAKERS[2], role: "diver" },
] as const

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
  return {
    n: 1,
    speakers: values.guide ? [...GUIDE_SPEAKERS] : [...SPEAKERS],
    turns: out,
    answers: [],
  }
}

/**
 * One turn in the owner's voice, their own or the copy of it, made the one way
 * the owner asked for all of theirs (C1564, C3125): 1.2 times as fast, its long
 * pauses cut.
 */
async function conditionTurn(
  ports: ReturnType<typeof nodePorts>,
  root: string,
  tid: string,
  take: Parameters<typeof conditionTake>[1]
): Promise<{
  readonly conditioned: ReadonlyArray<TimedWord>
  readonly durationMs: number
}> {
  const work = join("cache", "condition", tid)
  await mkdir(join(root, work), { recursive: true })
  const conditioned = await conditionTake(
    ports,
    take,
    DEFAULT_CONDITIONING,
    work,
    turnFile(tid),
    root,
    rnnoiseModel()
  )
  if (!conditioned.ok) fail(conditioned.problems)
  const facts = await ports.probe(turnFile(tid))
  if (facts === null) fail([`${tid} can't be read once conditioned`])
  return {
    conditioned: conditioned.value.words ?? [],
    durationMs: facts.durationMs,
  }
}

/** The podcast stage: each line from its take said beforehand, each turn in the owner's voice conditioned. */
async function podcast(
  episode: Episode,
  turns: ReadonlyArray<Turn>,
  root: string
): Promise<void> {
  if (values.takes === undefined || values.lines === undefined)
    fail(["--stage podcast takes --takes and --lines"])
  await reviewed(values.review, turns)
  const takes = here(values.takes)
  const lines = here(values.lines)
  await mkdir(join(root, "turns"), { recursive: true })
  const ports = nodePorts(root)
  const heardOf = new Map<string, ReadonlyArray<TimedWord>>()
  for (const take of episode.takes) {
    const file = join(takes, "..", "work", `${take}.heard.json`)
    heardOf.set(take, (await readAs(HeardSchema, file)).words)
  }
  for (const [i, t] of turns.entries()) {
    const tid = id(t.n)
    commandProgress().step({
      name: "making turn",
      of: { index: i + 1, total: turns.length },
    })
    if (existsSync(join(root, turnWordsFile(tid)))) continue
    let words: ReadonlyArray<TimedWord>
    if (t.who === "mo") {
      const heard = heardOf.get(t.take)
      if (heard === undefined)
        fail([`${tid}: ${t.take} isn't one of the episode's takes`])
      const span = { fromMs: t.fromMs, toMs: t.toMs }
      const { conditioned, durationMs } = await conditionTurn(
        ports,
        root,
        tid,
        {
          file: join(takes, `${t.take}.m4a`),
          span,
          words: spanWords(heard, span),
        }
      )
      words = shownWords(
        t.shown === undefined ? {} : { shown: t.shown },
        conditioned,
        durationMs
      )
    } else {
      const line = join(lines, `${tid}.wav`)
      const heard = await readAs(HeardSchema, join(lines, `${tid}.heard.json`))
      const saidMs = (await ports.probe(line))?.durationMs
      if (saidMs === undefined) fail([`${tid}: its line can't be read`])
      const a = aligned(t.said, heard.words, saidMs)
      for (const d of a.differs)
        console.log(`${tid} differs: said "${d.said}" heard "${d.heard}"`)
      if (values.guide && t.who === "sp")
        ({ conditioned: words } = await conditionTurn(ports, root, tid, {
          file: line,
          words: a.words,
        }))
      else {
        await levelTurn(ports, root, line, turnFile(tid))
        ;({ words } = a)
      }
    }
    await writeFile(
      join(root, turnWordsFile(tid)),
      `${JSON.stringify(words)}\n`
    )
    const pace = paceOf(
      framesOf(samplesOf(join(root, turnFile(tid))), 16_000),
      words.length
    )
    console.log(
      `made ${tid}: ${String(pace.wordsAMinute)} words a minute, longest silence ${(pace.longestSilenceMs / 1000).toFixed(2)} s`
    )
  }
  const version = versionOf(turns)
  const made = await madeTurns(root, version)
  const rests = restsOf(turns)
  const laid = laidPodcast(version, "kokoro", made, rests)
  if (!laid.ok) fail(laid.problems)
  commandProgress().step({ name: "laying the podcast" })
  const ms = await layAudio(
    ports,
    version.turns.map((t, i) => {
      const next = version.turns.at(i + 1)
      return {
        file: turnFile(t.id),
        pad:
          next === undefined
            ? null
            : { kind: "after" as const, ms: silenceBefore(next.id, rests) },
      }
    }),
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
  key: "key-v1",
  terminal: "terminal-v2",
  log: "terminal-v3",
  "cheat-sheet": "sheet-v1",
  pause: "sheet-v2",
  flow: "flow-v1",
  "stat-pair": "pair-v1",
} as const

/** The card kinds that are a picture, not a data card. */
const PICTURE_KINDS = ["still", "clip", "pic", "promo", "walk"] as const
type PictureKind = (typeof PICTURE_KINDS)[number]

const isPicture = (
  c: ScriptCard
): c is Extract<ScriptCard, { kind: PictureKind }> =>
  PICTURE_KINDS.some((kind) => kind === c.kind)

/**
 * A data card's params, from the script's shorthand; a live log's capture
 * read from its path from the script's folder, `scriptDir`.
 */
function cardOf(
  c: Exclude<ScriptCard, { kind: PictureKind }>,
  scriptDir: string
): BurnIn {
  switch (c.kind) {
    case "log": {
      const file = resolve(scriptDir, c.source)
      if (!existsSync(file)) fail([`${c.source}: no capture at ${file}`])
      const read = captureLines(readFileSync(file, "utf8"), {
        ...(c.command === undefined ? {} : { command: c.command }),
        ...(c.keep === undefined ? {} : { keep: c.keep }),
        ...(c.from === undefined ? {} : { from: c.from }),
        ...(c.to === undefined ? {} : { to: c.to }),
        ...(c.speed === undefined ? {} : { speed: c.speed }),
      })
      if (!read.ok) fail(read.problems.map((p) => `${c.source}: ${p}`))
      // Each line checked here, so a refusal names its line in the capture.
      const refused = read.lines.flatMap((l, i) => {
        const n = read.numbers[i]
        const why = logLineProblem(
          n === null
            ? `${c.source}'s command`
            : `${c.source} line ${String(n)}`,
          l
        )
        return why === null ? [] : [why]
      })
      if (read.lines.length > MOST_LOG_LINES)
        refused.push(
          `${c.source}: ${String(read.lines.length)} lines with the command, and a live log holds ${String(MOST_LOG_LINES)}: narrow \`from\` and \`to\``
        )
      if (refused.length > 0) fail(refused)
      return {
        kind: "terminal",
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "LIVE LOG",
          title: c.title,
          ...(c.bar === undefined ? {} : { bar: c.bar }),
          lines: read.lines,
        },
      }
    }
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
    case "key": {
      return {
        kind: "card",
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "",
          headline: c.words,
          note: c.note ?? "",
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
    case "pause": {
      return {
        kind: "cheat-sheet",
        design: DESIGNS[c.kind],
        params: {
          kicker: c.kicker ?? "PAUSE HERE",
          title: c.title,
          ...(c.assumes === undefined ? {} : { assumes: c.assumes }),
          rows: c.steps,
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
          steps: journeySteps(c.nodes, c.stage),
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

/** Each chapter's card on its turn (`stageScript`), then each turn's own data card. */
function cardsOf(
  turns: ReadonlyArray<Turn>,
  chapters: ReadonlyArray<Chapter>,
  chapterTurns: StagedScript["chapterTurns"],
  scriptDir: string
): Array<TurnCard> {
  const cards = chapters.flatMap((c, i): Array<TurnCard> => {
    const turn = chapterTurns.at(i) ?? null
    if (turn === null) return []
    return [
      {
        turn,
        card: {
          kind: "flow",
          design: DESIGNS.flow,
          params: {
            kicker: `PART ${String(i + 1)} OF ${String(chapters.length)}`,
            title: `${c.title}: ${c.sub}`,
            steps: chapterSteps(chapters, i),
          },
        },
      },
    ]
  })
  for (const t of turns) {
    const c = t.card
    if (c === undefined) continue
    if (isPicture(c)) continue
    cards.push({ turn: id(t.n), card: cardOf(c, scriptDir) })
  }
  return cards
}

/** Each line that asks for its own silence before it. */
const restsOf = (turns: ReadonlyArray<Turn>): Rests =>
  new Map(
    turns.flatMap((t) =>
      t.who === "mo" || t.rest === undefined ? [] : [[id(t.n), t.rest]]
    )
  )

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
 * The part of a walk a `walk` card plays, with each of its screens' file and
 * its path in a cut's folder, or why it can't be played.
 */
function walkOf(
  c: Extract<ScriptCard, { kind: "walk" }>,
  scriptDir: string
):
  | {
      readonly ok: true
      readonly picture: Extract<TurnPicture["picture"], { kind: "walk" }>
      readonly from: ReadonlyArray<string>
    }
  | { readonly ok: false; readonly problem: string } {
  const folder = resolve(scriptDir, c.source)
  const file = join(folder, "walk.json")
  if (!existsSync(file)) return { ok: false, problem: `no walk at ${file}` }
  const read = WalkFileSchema.safeParse(
    jsonOr(readFileSync(file, "utf8"), file)
  )
  if (!read.success)
    return { ok: false, problem: `${file}: ${read.error.message}` }
  const [first, last] = c.steps ?? [1, read.data.snips.length]
  if (last > read.data.snips.length)
    return {
      ok: false,
      problem: `${c.source} has ${String(read.data.snips.length)} steps, not ${String(last)}`,
    }
  const marks = wayIn(read.data, c.way, first - 1, last)
  if ("lost" in marks)
    return {
      ok: false,
      problem: `${c.source} makes no tap called "${marks.lost}", in the order the way gives`,
    }
  const walk = walkSlice(read.data, first - 1, last)
  const from = walk.snips.map((s) => join(folder, s.file))
  for (const each of from) {
    const size = pngSize(readFileSync(each))
    if (size === null) return { ok: false, problem: `${each} is no PNG` }
    const why = walkPictureProblem(read.data, size)
    if (why !== null) return { ok: false, problem: `${each} ${why}` }
  }
  return {
    ok: true,
    from,
    picture: {
      kind: "walk",
      walk,
      files: walk.snips.map((s) => `${basename(folder)}-${basename(s.file)}`),
      aside: { kicker: c.kicker, title: c.title, way: c.way, ...marks },
    },
  }
}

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
    if (c.kind === "still" || c.kind === "clip") {
      const from = resolve(scriptDir, c.source)
      const source = `pictures/${basename(from)}`
      if (!placed(turn, source, from)) continue
      if (!existsSync(from)) {
        problems.push(`${turn}: no ${c.kind} at ${from}`)
        continue
      }
      pictures.push({
        turn,
        picture:
          c.kind === "still"
            ? { kind: "still", source }
            : { kind: "promo", source, ms: clipMs(from), once: true },
      })
      continue
    }
    if (c.kind === "walk") {
      const walked = walkOf(c, scriptDir)
      if (!walked.ok) {
        problems.push(`${turn}: ${walked.problem}`)
        continue
      }
      const { picture, from } = walked
      if (picture.files.every((f, i) => placed(turn, `pictures/${f}`, from[i])))
        pictures.push({ turn, picture })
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

/**
 * Whoever of the cast is on screen in one scene (#3683's sideline: Mochi
 * left, Tin Bird right), framed as `castFramings` chose: who speaks mouths its
 * words, the other hears them, and one who points looks at the place.
 */
function castOf(
  said: string,
  shot: Shot,
  turn: Turn,
  asking: boolean,
  framing: CastFraming,
  genre: Episode["genre"]
): Array<BurnIn> {
  const voiceInMs = shot.voiceInMs
  const ws = shot.take?.words ?? []
  const voice = voiceOfLine(turn, values.guide)
  const owner = SAID_BY[voice] === "mochi"
  const there = castDuring(voice, asking, genre).map((during, k) => ({
    during,
    k,
    framed: framing[during.character],
  }))
  if (there.every(({ framed }) => framed === undefined)) return []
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
  const cue =
    turn.point === undefined
      ? -1
      : pointedWord(
          ws.map((w) => w.text),
          turn.point.on
        )
  const seed = Number(shot.id.slice(1))
  return there.flatMap(({ during, k, framed }): Array<BurnIn> => {
    if (framed === undefined) return []
    const { pointsAt, ...placed } = framed
    const at =
      pointsAt === undefined
        ? undefined
        : pointFrom(
            pointsAt,
            shot.layout === POINTED_LAYOUT ? POINTED_LAYOUT : "cards"
          )
    const beat = {
      ...during,
      ...placed,
      // The water is the bubble's, so a diver never leaves it.
      ...("role" in during ? { frame: "circle" } : {}),
      ...(during.speaking
        ? { words: words.map((w, i) => (i === cue ? { ...w, cue: true } : w)) }
        : heard),
    }
    return [
      {
        kind: "host",
        design: "cast-v1",
        params: { seed: seed * 2 + k, beats: pointing(beat, at, words[cue]) },
      },
    ]
  })
}

/**
 * A character's beats over a scene: one, or, where it points, one until the
 * word it points on and one from there that looks at the place, so the
 * pointing is seen to happen (C2969). Tin Bird's wing follows its look
 * (C1525); Mochi's paw is raised by a `target`, on the cue.
 */
function pointing<B extends { readonly character: HostCharacter }>(
  beat: B,
  at: { readonly x: number; readonly y: number } | undefined,
  on: { readonly startMs: number } | undefined
): ReadonlyArray<B & { readonly atMs: number }> {
  if (at === undefined) return [{ atMs: 0, ...beat }]
  const points = {
    ...beat,
    lookAt: at,
    ...(beat.character === "mochi" ? { target: at } : {}),
  }
  const atMs = on?.startMs ?? 0
  return atMs === 0
    ? [{ atMs, ...points }]
    : [
        { atMs: 0, ...beat },
        { atMs, ...points },
      ]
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
 * A reaction layer over every talk scene: the design and its params, the
 * curve and what it draws from. The curve is meant to be the listener
 * model's (`listenerCurve`, C2511), but it is made outside this recorder
 * and handed in until #4080 wires it. Times are in ms from the first
 * turn's start. Only a talk-layout design:
 * the Ember sidebar's (`exit-queue-v1`, `auditorium-v1`) draw on the Ember
 * stage, which this recorder doesn't render. The params are the burn-in's
 * own (`ReactionParamsSchema`), checked when each burn-in is prepared, so
 * they are read here only as an object.
 */
const ReactionSchema = z.object({
  design: z.enum(["arena-v1", "stream-v1", "curve-v1"]),
  params: z.record(z.string(), z.unknown()),
})

/** Each talk scene's reaction burn-in, every one reading the same curve. */
function reactionsOf(
  file: string,
  list: CutList,
  turnOf: ReadonlyMap<string, Turn>
): Map<string, BurnIn> {
  const r = ReactionSchema.parse(JSON.parse(readFileSync(file, "utf8")))
  const out = new Map<string, BurnIn>()
  let at = 0
  for (const shot of list.shots) {
    if (!turnOf.has(shot.id)) continue
    out.set(shot.id, {
      kind: "reaction",
      design: r.design,
      params: { ...r.params, fromMs: at },
    })
    at += shot.durationMs
  }
  return out
}

/** Where the renderer put a scene (`shot-times.json`). */
const ShotTimeSchema = z.object({
  id: z.string(),
  cut: z.string().nullable(),
  startMs: z.number(),
  durationMs: z.number(),
})

async function video(
  episode: Episode,
  turns: ReadonlyArray<Turn>,
  chapters: ReadonlyArray<Chapter>,
  root: string
): Promise<void> {
  const cut = CUTS.find((c) => c === values.cut)
  if (cut === undefined)
    fail([`--cut ${String(values.cut)}: a cut is ${CUTS.join(" or ")}`])
  // A place to point at is the 16:9 frame's; the 9:16 lays the scene out anew.
  const points = cut === "landscape"
  if (!points && turns.some((t) => t.point !== undefined))
    console.log("nobody points in the 9:16: what is shown has the screen")
  const staged = stageScript(turns, chapters, values.guide)
  if (staged.problems.length > 0)
    fail(["It can't be staged:", ...staged.problems])
  chapters.forEach((c, i) => {
    if (staged.chapterTurns.at(i) === null)
      console.log(`${c.title}: its card isn't shown, its lines all introduce`)
  })
  const { lines } = staged
  const reasons = castReasons(lines)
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
  const cards = cardsOf(
    turns,
    chapters,
    staged.chapterTurns,
    dirname(here(values.script ?? "."))
  )
  const reasonOf = new Map(lines.map((l, i) => [l.id, reasons[i]]))
  const cuts = conversationCutLists({
    state: replayed.state,
    title: episode.title,
    series: {
      portrait: await conversationSeries("portrait"),
      landscape: await conversationSeries("landscape"),
    },
    heard: heardTurnTakes(made),
    cards,
    pictures,
    rests: restsOf(turns),
    stamp: { sources: episode.sources, date: episode.date },
    staging: {
      cleared: new Set(
        lines.flatMap((l, i) => (isCasts(reasons[i]) ? [l.id] : []))
      ),
      uncaptioned: new Set(
        lines.flatMap((l) => (CAPTIONED[l.voice] ? [] : [l.id]))
      ),
    },
  })
  if (!cuts.ok) fail(["It can't be cut:", ...cuts.problems])
  for (const line of cuts.value.unplaced) console.log(`untinted: ${line}`)
  await writeFile(join(root, "chapters.json"), `${JSON.stringify(chapters)}\n`)
  const turnOf = new Map(turns.map((t) => [id(t.n), t]))
  if (turns.some((t) => t.who === "mo")) {
    const [mochi] = castDuring("owner", false, episode.genre)
    console.log(
      `the owner's own takes: Mochi ${mochi.cover === undefined ? "in the water" : `behind the ${mochi.cover}`}, for a ${episode.genre} episode`
    )
  }
  const list = cuts.value.cuts[cut]
  const shotOf = new Map(list.shots.map((s) => [s.id, s]))
  const problems = bareVoiceProblems(
    lines.flatMap(({ id: line, voice, shows }, i) => {
      const shot = shotOf.get(line)
      if (shot === undefined) return []
      return [
        {
          id: line,
          // A point nobody makes brings nothing new to look at.
          reason:
            !points && reasons[i].kind === "point"
              ? { kind: "none" }
              : reasons[i],
          shows,
          durationMs: shot.durationMs,
          captioned: CAPTIONED[voice],
          movesMs: movesFor(shot, shows),
        },
      ]
    })
  )
  // A take with no `shown` words is known only by its hearing.
  const unsaid = turns.flatMap((t) => {
    const on = t.point?.on
    const words = shotOf.get(id(t.n))?.take?.words ?? []
    return on === undefined ||
      pointedWord(
        words.map((w) => w.text),
        on
      ) !== -1
      ? []
      : [unsaidPoint(id(t.n), on)]
  })
  if (problems.length + unsaid.length > 0)
    fail(["It can't be staged:", ...problems, ...unsaid])
  const framings = castFramings(
    lines.map((line, i) => ({
      reason: reasons[i],
      voice: line.voice,
      shared: CUT_LAYOUTS[cut].talk === "cards",
      ...(line.point === undefined
        ? {}
        : {
            tilts: pointTilts(
              line.point,
              (shotOf.get(line.id)?.burnIns.length ?? 0) > 0
                ? POINTED_LAYOUT
                : "cards"
            ),
          }),
    })),
    { points }
  )
  const framingOf = new Map(lines.map((l, i) => [l.id, framings[i]]))
  for (const said of castRhythm(
    lines.map(({ id: line }, i) => ({ id: line, framing: framings[i] }))
  ))
    console.log(said)
  const reactions =
    values.reaction === undefined
      ? new Map<string, BurnIn>()
      : reactionsOf(here(values.reaction), list, turnOf)
  const cast: CutList = {
    ...list,
    shots: list.shots.map((laid) => {
      const turn = turnOf.get(laid.id)
      const reason: CastReason | undefined = reasonOf.get(laid.id)
      if (turn === undefined || reason === undefined) return laid
      const shot: Shot =
        points && reason.kind === "point" && laid.burnIns.length > 0
          ? { ...laid, layout: POINTED_LAYOUT }
          : laid
      const framing = framingOf.get(laid.id) ?? {}
      const reaction = reactions.get(shot.id)
      return {
        ...shot,
        ...pushOf(shot, turn),
        burnIns: [
          ...shot.burnIns,
          ...castOf(root, shot, turn, asks(turn), framing, episode.genre),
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
  const times = z
    .array(ShotTimeSchema)
    .parse(
      JSON.parse(await readFile(join(root, cut, "shot-times.json"), "utf8"))
    )
  await writeFile(
    join(root, `${cut}.srt`),
    subtitles(linesInVideo(cast, times), CUT_FRAMES[cut])
  )
  console.log(`wrote ${cut}.srt`)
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

await runCommand(() => sayingWhere("record:conversation-script", values, main))
