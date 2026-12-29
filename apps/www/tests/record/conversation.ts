/**
 * Records one conversation essay (PDG2 d2 #3599, HOST13 #3555): home's
 * `conversation` job, in two stages over one record.
 *
 *   pnpm --filter www record:conversation --record-file <key>.json --stage podcast --voice kokoro --speaker http://kokoro:8880 --takes <dir> --out <dir>
 *   pnpm --filter www record:conversation --record-file <key>.json --stage video --podcast <dir> --dist /opt/stage --brand /brand --out <dir>
 *
 * `--record-file` is what home hands the job for one stage
 * (`ConversationJobSchema`): the stage, the line voice, the feed, the
 * version, the video's key, and the record as home keeps it
 * (`GET /conversations/:id`). `--stage` and `--voice` must say what it says.
 * Every file is written straight into `--out`.
 *
 * - **`--stage podcast`**: the version as audio only, before any picture
 *   (`@some-ui/video-render`'s `podcastPlan`). Each agent's line is said by
 *   home's speaker in the job's voice (`LINE_VOICES`; a voice home's speaker
 *   doesn't say is refused, never said in another), and each span of the
 *   owner's takes conditioned (`conditionTake`) from `--takes`, the folder
 *   home hands them in (`<id>.<ext>`, `<id>.words.json`). It writes
 *   `turns/<turn>.wav` and `turns/<turn>.words.json` per turn, then
 *   `podcast.wav`, the turns laid end to end, and `podcast.timed.json`, who
 *   says each word when (`laidPodcast`). Home reads `podcast.wav`'s length
 *   into the record's `heard`.
 * - **`--stage video`**: the green-lit version, from the turn files of its
 *   podcast in `--podcast`, as both cuts (`conversationCutLists`):
 *   `portrait.mp4` and `landscape.mp4`, each rendered in its own folder
 *   `<cut>/` and its cut list kept as `cut-list.<cut>.json`, and the
 *   portrait cut's thumbnail beside them.
 *
 * It takes the flags every home recorder takes (`CALL_OPTIONS`). Needs
 * `ffmpeg` and `ffprobe` on `PATH`.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import {
  conditionTake,
  conversationCutLists,
  ConversationJobSchema,
  CUTS,
  DEFAULT_CONDITIONING,
  episodeTitle,
  greenLitVersion,
  heardTurnTakes,
  laidPodcast,
  parseConversationRecord,
  PODCAST_POLICY,
  podcastPlan,
  shownWords,
  spanWords,
  takeFilesOf,
  TimedWordSchema,
  turnFile,
  turnWordsFile,
} from "@some-ui/video-render"
import type {
  ConversationJob,
  ConversationState,
  MadeTurn,
  PodcastVersion,
  TimedWord,
} from "@some-ui/video-render"
import {
  layAudio,
  levelTurn,
  nodePorts,
  rnnoiseModel,
  sayLines,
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
import { policyOf } from "./voiced"

const { values } = parseArgs({
  options: {
    "record-file": { type: "string" },
    stage: { type: "string" },
    voice: { type: "string" },
    takes: { type: "string" },
    podcast: { type: "string" },
    out: { type: "string", default: "out/conversation" },
    ...CALL_OPTIONS,
  },
})

const WordsSchema = z.array(TimedWordSchema)

/** A words file home or the speaker wrote, or the reason it can't be read. */
async function wordsIn(file: string): Promise<ReadonlyArray<TimedWord>> {
  const parsed = WordsSchema.safeParse(
    jsonOr(await readFile(file, "utf8"), file)
  )
  if (!parsed.success) fail([`${file} isn't a take's word times`])
  return parsed.data
}

/** What home handed for this stage, and the record's state, or why it can't be read. */
async function jobOf(file: string): Promise<{
  readonly job: ConversationJob
  readonly state: ConversationState
  readonly version: PodcastVersion
}> {
  const text = await readFile(here(file), "utf8")
  const job = ConversationJobSchema.safeParse(jsonOr(text, file))
  if (!job.success) fail([`${file} isn't a stage home handed the job`])
  const parsed = parseConversationRecord(job.data.record)
  if (!parsed.ok)
    fail([`${file} holds no conversation home keeps:`, ...parsed.problems])
  const { state } = parsed.value
  if (state.phase === "new") fail([`${file}: the conversation has no topic`])
  const differs = (flag: "stage" | "voice"): ReadonlyArray<string> => {
    const value = values[flag]
    return value === undefined || value === job.data[flag]
      ? []
      : [`--${flag} ${value}, and the stage home handed says ${job.data[flag]}`]
  }
  const problems = [
    ...differs("stage"),
    ...differs("voice"),
    ...((state.topic.feed ?? "cards-essay") === job.data.feed
      ? []
      : [
          `it is handed for ${job.data.feed}, and its topic names ${state.topic.feed ?? "cards-essay"}`,
        ]),
  ]
  if (problems.length > 0) fail(problems)
  const version = state.versions.find((v) => v.n === job.data.version)
  if (version === undefined)
    fail([`the conversation has no version ${String(job.data.version)}`])
  return { job: job.data, state, version }
}

/** Each turn's audio and words, as the podcast stage left them in `root`. */
async function madeTurns(
  root: string,
  version: PodcastVersion
): Promise<ReadonlyArray<MadeTurn>> {
  const ports = nodePorts(root)
  const made: Array<MadeTurn> = []
  for (const turn of version.turns) {
    const facts = await ports.probe(turnFile(turn.id))
    if (facts === null)
      fail([
        `${turnFile(turn.id)} can't be read: the podcast stage made no audio for it`,
      ])
    made.push({
      turn: turn.id,
      ms: facts.durationMs,
      words: await wordsIn(join(root, turnWordsFile(turn.id))),
    })
  }
  return made
}

/** The podcast stage: each turn said or conditioned, then laid as one. */
async function podcast(
  { voice }: ConversationJob,
  version: PodcastVersion,
  root: string
): Promise<void> {
  const plan = podcastPlan(version, voice)
  if (!plan.ok) fail(plan.problems)
  const { lines, spans } = plan.value
  if (spans.length > 0 && values.takes === undefined)
    fail([
      "its owner's turns play takes: --takes names the folder home handed them in",
    ])
  const policy = policyOf(values)
  await mkdir(join(root, "turns"), { recursive: true })
  const ports = nodePorts(root)
  console.log(`scenes ${String(lines.length + spans.length)}`)
  await sayLines({
    root,
    ports,
    lines: lines.map((l) => ({
      file: l.file.replace(/\.wav$/u, ""),
      said: l.said,
      voice: l.voice,
    })),
    speaker: values.speaker,
    policy,
    announce: false,
  })
  for (const { file } of lines) await levelTurn(ports, root, file, file)
  if (values.takes !== undefined) {
    const at = here(values.takes)
    const files = takeFilesOf(
      {
        answered: [...new Set(spans.map((s) => s.take))],
        silent: [],
        unheard: [],
        noun: "take",
      },
      await readdir(at)
    )
    if (!files.ok)
      fail([`The takes in ${at} don't fit the version:`, ...files.problems])
    const takeOf = new Map(Object.entries(files.value))
    for (const [i, s] of spans.entries()) {
      commandProgress().step({
        name: "the owner's turn",
        of: { index: i + 1, total: spans.length },
      })
      const take = takeOf.get(s.take)
      if (take === undefined) fail([`${s.turn}: home handed no take ${s.take}`])
      const work = join("cache", "condition", s.turn)
      await mkdir(join(root, work), { recursive: true })
      // Only the turn's own words: a span of a longer take shows none of the rest.
      const heard =
        take.words === null ? null : await wordsIn(join(at, take.words))
      const conditioned = await conditionTake(
        ports,
        {
          file: join(at, take.audio),
          ...(s.span === undefined ? {} : { span: s.span }),
          ...(heard === null
            ? {}
            : { words: s.span ? spanWords(heard, s.span) : heard }),
        },
        s.conditioning ?? DEFAULT_CONDITIONING,
        work,
        s.file,
        root,
        rnnoiseModel()
      )
      if (!conditioned.ok) fail(conditioned.problems)
      const facts = await ports.probe(s.file)
      if (facts === null) fail([`${s.file} can't be read once conditioned`])
      const words = shownWords(
        s,
        conditioned.value.words ?? [],
        facts.durationMs
      )
      await writeFile(
        join(root, turnWordsFile(s.turn)),
        `${JSON.stringify(words)}\n`
      )
      console.log(`recorded ${s.file}`)
    }
  }
  const laid = laidPodcast(version, voice, await madeTurns(root, version))
  if (!laid.ok) fail(laid.problems)
  commandProgress().step({ name: "laying the podcast" })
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
  console.log(`wrote ${join(root, "podcast.wav")}`)
}

/** The video stage: the green-lit version as both cuts, from the podcast's turns. */
async function video(
  state: ConversationState,
  version: PodcastVersion,
  root: string
): Promise<void> {
  if (greenLitVersion(state)?.n !== version.n)
    fail([
      `version ${String(version.n)} isn't the one green-lit: only a green-lit version is cut`,
    ])
  if (state.phase === "new") fail(["the conversation has no topic"])
  if (values.podcast === undefined)
    fail(["--podcast names the folder its podcast was made in"])
  const said = here(values.podcast)
  const made = await madeTurns(said, version)
  const series = {
    portrait: await conversationSeries("portrait"),
    landscape: await conversationSeries("landscape"),
  }
  const title = episodeTitle(state.topic.said)
  const cuts = conversationCutLists({
    state,
    title,
    series,
    heard: heardTurnTakes(made),
  })
  if (!cuts.ok) fail(["It can't be cut:", ...cuts.problems])
  for (const line of cuts.value.unplaced) console.log(`untinted: ${line}`)
  await renderConversationCuts({
    root,
    said,
    turns: version.turns.map((t) => t.id),
    title,
    cuts: CUTS.map((cut) => [cut, cuts.value.cuts[cut]] as const),
    values,
  })
}

async function main(): Promise<void> {
  const file = values["record-file"]
  if (file === undefined)
    fail(["usage: record:conversation --record-file <key>.json"])
  const { job, state, version } = await jobOf(file)
  const root = here(values.out)
  await mkdir(root, { recursive: true })
  if (job.stage === "podcast") await podcast(job, version, root)
  else await video(state, version, root)
}

await runCommand(() => sayingWhere("record:conversation", values, main))
