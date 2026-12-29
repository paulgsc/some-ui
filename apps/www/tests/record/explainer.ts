/**
 * Makes an explainer essay's podcast from its script, on CPU, in one command
 * (#4119): the same script `record:conversation-script` reads, voiced in the
 * cast the owner chose (the cast file in Drive, `explainer-cast.ts`), each line heard
 * back, stitched by that recorder's own podcast stage, and kept as an mp3.
 * `docs/conversation-essays.md`, "Explainer essays", is the method; this is
 * its production half.
 *
 *   pnpm --filter www record:explainer --episode <episode.json> --script <script.json> --work <dir> --name <name-vN> --review <review.json> [--takes <dir>] [--video [--backgrounds <dir>] [--brand <dir>]]
 *
 * - `--work` is where everything it makes is kept: the owner's reference
 *   clip, a copy and hearing of each take, each line's audio and hearing, the
 *   podcast and `<name>.mp3`. It is
 *   refused inside any git work tree, so the owner's voice never reaches a repo.
 * - `--review` is the script's review (`review:essay`): nothing is voiced
 *   without one, or while a finding of it has no answer (C2986). It is kept
 *   beside the podcast as `<name>.review.json`.
 * - `--takes` is the owner's own recordings (`<take>.m4a`), when the script
 *   plays any (`mo`): each is heard here, and its spans laid in their own recorded voice. They
 *   are heard before `--review` is asked for: run without one first, then give `review:essay`
 *   the folder it prints, `--heard`.
 * - `--venv` is the Python environment (default
 *   `~/.cache/some-ui/essay-voice`), made from the pinned requirements in
 *   `packages/video-render/essay-voice/` when it is missing. VoxCPM2, which needs another PyTorch, has one
 *   of its own beside it (`<venv>-voxcpm2`), made only for a cast that names it.
 * - `--video` then makes a guide's video, `<name>.mp4`, 16:9 (C2742), and its subtitles, `<name>.srt`: the
 *   recorder's own video stage over the same podcast, with `--guide`, so the
 *   script's cards, pause cards and walks of the app are drawn. The stage's
 *   page is built each time. `--backgrounds` is the screened footage the
 *   script names (`podcast/backgrounds` on Drive), and `--brand` is home's brand folder, for the music bed.
 * - A line already said with the same words, voice and reference is kept, so after a
 *   reword only that line is said again.
 * - A line VoxCPM2 says is tried with each of the cast's seeds in order until
 *   it is heard as written, and the closest take is laid (`takeLaid`).
 *
 * Needs `uv`, `python3.12`, `ffmpeg`, `ffprobe`, and `DRIVE_SA_KEY_B64` when
 * a line is in the owner's voice.
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { copyFile, mkdir, rename, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

import { assertNever } from "@some-ui/core-utils"
import {
  CONVERSATION_POLICY,
  ExplainerCastSchema,
  foldChapters,
  OWNER_ENGINES,
  partings,
  pointedWord,
  spanWords,
  stageScript,
  takeLaid,
  unsaidPoint,
} from "@some-ui/video-render"
import type { z } from "zod"

import { fail, here, runCommand } from "./command"
import {
  EpisodeSchema,
  HeardSchema,
  id,
  readAs,
  ScriptSchema,
} from "./conversation-script-schema"
import type { Turn } from "./conversation-script-schema"
import { reviewed } from "./review-gate"

/** A seat a script's line is said from: the guide (`tb`) or the owner (`sp`). */
type Seat = Exclude<Turn["who"], "mo">

/** The voices the voicer says a line in (`SAYERS` in `essay_voice.py`). */
type ExplainerVoice = "stock" | "owner"

/**
 * The owner's cast (2026-12-22, version D): Chatterbox's stock voice guides,
 * and a copy of the owner's voice asks the owner's questions and says
 * their lines. Which engine makes that copy, and from what, is the cast file's.
 */
const EXPLAINER_CAST = {
  tb: "stock",
  sp: "owner",
} as const satisfies Readonly<Record<Seat, ExplainerVoice>>

/**
 * How an explainer is voiced and heard. Policy, moved with the story
 * (C771). Which take the owner's voice is copied from, and which span of it,
 * is the cast file in Drive, read at run time; the repo names only where it
 * is (C2634).
 */
const EXPLAINER_VOICING = {
  cast: "podcast/reference/cast.json",
  /** The seed Chatterbox says every line with. */
  seed: 7,
  whisper: "small.en",
  mp3Kbps: 128,
} as const

const { values } = parseArgs({
  options: {
    episode: { type: "string" },
    script: { type: "string" },
    work: { type: "string" },
    name: { type: "string" },
    review: { type: "string" },
    takes: { type: "string" },
    venv: { type: "string" },
    video: { type: "boolean", default: false },
    backgrounds: { type: "string" },
    brand: { type: "string" },
  },
})

const VOICER = fileURLToPath(
  new URL("../../../../packages/video-render/essay-voice/", import.meta.url)
)
const RECORDER = fileURLToPath(
  new URL("conversation-script.ts", import.meta.url)
)

const run = (command: string, args: ReadonlyArray<string>): void => {
  execFileSync(command, args, { stdio: "inherit" })
}

/**
 * The git work tree `dir` would sit in, if any: this checkout or any other
 * clone that could be pushed. Read from the nearest folder that exists, its
 * links followed, since `dir` may not exist yet.
 */
function repoAround(dir: string): string | null {
  let at = dir
  while (!existsSync(at)) at = dirname(at)
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: realpathSync(at),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return null
  }
}

/** Each engine's pins: PyTorch from its own index, then the rest. */
const PINS = {
  chatterbox: ["requirements-torch.txt", "requirements.txt"],
  voxcpm2: ["requirements-voxcpm2-torch.txt", "requirements-voxcpm2.txt"],
} as const satisfies Readonly<
  Record<keyof typeof OWNER_ENGINES, readonly [string, string]>
>

/** An engine's Python, made from its pinned requirements when missing. */
function pythonOf(venv: string, files: readonly [string, string]): string {
  const python = join(venv, "bin", "python")
  const pins = createHash("sha256")
  for (const file of files) pins.update(readFileSync(join(VOICER, file)))
  const want = pins.digest("hex")
  // Written only once every install has finished, so a half-made venv, or
  // one made from other pins, is installed into again.
  const ready = join(venv, "essay-voice.pins")
  if (existsSync(ready) && readFileSync(ready, "utf8") === want) return python
  console.log(`making ${venv} (a few minutes, once)`)
  // Made afresh, so a venv from other pins keeps nothing they dropped; a
  // folder that holds anything but a venv is never cleared.
  if (existsSync(venv) && !existsSync(join(venv, "pyvenv.cfg")))
    fail([`--venv ${venv} holds something other than a venv; name another`])
  run("uv", ["venv", "--clear", "--python", "python3.12", venv])
  // The pins are the whole install (requirements.txt says why), so the
  // second file is installed as listed, its packages' own declared
  // dependencies left out.
  run("uv", [
    "pip",
    "install",
    "--python",
    python,
    "-r",
    join(VOICER, files[0]),
  ])
  run("uv", [
    "pip",
    "install",
    "--python",
    python,
    "--no-deps",
    "-r",
    join(VOICER, files[1]),
  ])
  writeFileSync(ready, want)
  return python
}

/** A line to say, as the voicer reads it. */
type Line = {
  readonly id: string
  readonly voice: ExplainerVoice
  readonly said: string
}

/** The words the voicer heard in a line's take, in `dir`. */
const heardIn = async (
  dir: string,
  line: Line
): Promise<z.infer<typeof HeardSchema>["words"]> =>
  (await readAs(HeardSchema, join(dir, `${line.id}.heard.json`))).words

/**
 * Says each line with the cast's seeds in order, stopping for a line at its
 * first take heard as written, and keeps in `out` the take each is laid
 * from. `say` leaves a seed's takes in the folder it returns.
 */
async function sayTried(
  lines: ReadonlyArray<Line>,
  seeds: ReadonlyArray<number>,
  out: string,
  say: (lines: ReadonlyArray<Line>, seed: number) => Promise<string>
): Promise<void> {
  const tried = new Map<string, Array<{ dir: string; parts: number }>>()
  let left = lines
  for (const seed of seeds) {
    if (left.length === 0) break
    const dir = await say(left, seed)
    const again: Array<Line> = []
    for (const line of left) {
      const parts = partings(line.said, await heardIn(dir, line))
      tried.set(line.id, [...(tried.get(line.id) ?? []), { dir, parts }])
      if (parts > 0) again.push(line)
    }
    left = again
  }
  await mkdir(out, { recursive: true })
  for (const line of lines) {
    const takes = tried.get(line.id) ?? []
    const laid = takeLaid(takes.map((take) => take.parts))
    const take = laid === null ? undefined : takes[laid]
    if (take === undefined) fail([`${line.id}: no take was made of it`])
    // The hearing last: one that is there vouches for the audio beside it.
    for (const file of [`${line.id}.wav`, `${line.id}.heard.json`])
      await copyFile(join(take.dir, file), join(out, file))
  }
}

/**
 * Says every line and keeps each one's audio and hearing in `out`: the guide's
 * with Chatterbox, and the owner's with the engine the cast in Drive names.
 */
async function sayLines(
  lines: ReadonlyArray<Line>,
  {
    python,
    venv,
    root,
    out,
  }: {
    readonly python: string
    readonly venv: string
    readonly root: string
    readonly out: string
  }
): Promise<void> {
  const voicer = join(VOICER, "essay_voice.py")
  const say = async (
    engine: keyof typeof OWNER_ENGINES,
    of: ReadonlyArray<Line>,
    how: {
      readonly python: string
      readonly out: string
      readonly seed: number
      readonly reference: string | null
      readonly settings?: Readonly<Record<string, string | number>>
    }
  ): Promise<void> => {
    const file = join(root, `lines.${engine}.json`)
    await writeFile(file, `${JSON.stringify(of, null, 1)}\n`)
    run(how.python, [
      "-I",
      voicer,
      "lines",
      "--engine",
      engine,
      "--lines",
      file,
      "--out",
      how.out,
      ...(how.reference === null ? [] : ["--reference", how.reference]),
      ...(how.settings === undefined
        ? []
        : ["--settings", JSON.stringify(how.settings)]),
      "--seed",
      String(how.seed),
      "--whisper",
      EXPLAINER_VOICING.whisper,
    ])
  }
  const { seed } = EXPLAINER_VOICING
  if (!lines.some((line) => line.voice === "owner"))
    return say("chatterbox", lines, { python, out, seed, reference: null })
  const castFile = join(root, "reference", "cast.json")
  run(python, [
    "-I",
    voicer,
    "cast",
    "--path",
    EXPLAINER_VOICING.cast,
    "--out",
    castFile,
  ])
  const { owner } = await readAs(ExplainerCastSchema, castFile)
  const { rate, quietEndLeastMs } = OWNER_ENGINES[owner.engine]
  const reference = join(root, "reference", "owner.wav")
  run(python, [
    "-I",
    voicer,
    "reference",
    "--drive-id",
    owner.reference.driveId,
    "--start-seconds",
    String(owner.reference.startSeconds),
    "--seconds",
    String(owner.reference.seconds),
    ...(quietEndLeastMs === null
      ? []
      : ["--quiet-end-least-ms", String(quietEndLeastMs)]),
    "--rate",
    String(rate),
    "--out",
    reference,
  ])
  switch (owner.engine) {
    case "chatterbox": {
      return say("chatterbox", lines, { python, out, seed, reference })
    }
    case "voxcpm2": {
      // One engine after the other: VoxCPM2 alone takes most of a small machine's memory.
      await say(
        "chatterbox",
        lines.filter((line) => line.voice === "stock"),
        { python, out, seed, reference: null }
      )
      const voxcpm2 = pythonOf(`${venv}-voxcpm2`, PINS.voxcpm2)
      const settings = {
        words: owner.reference.words,
        guidance: owner.guidance,
        steps: owner.steps,
      }
      return sayTried(
        lines.filter((line) => line.voice === "owner"),
        owner.seeds,
        out,
        async (left, tried) => {
          const dir = join(root, "tried", `seed-${String(tried)}`)
          await say("voxcpm2", left, {
            python: voxcpm2,
            out: dir,
            seed: tried,
            reference,
            settings,
          })
          return dir
        }
      )
    }
    default: {
      return assertNever(owner)
    }
  }
}

async function main(): Promise<void> {
  const { episode, script, work, name } = values
  if (
    episode === undefined ||
    script === undefined ||
    work === undefined ||
    name === undefined
  )
    fail([
      "usage: record:explainer --episode <episode.json> --script <script.json> --work <dir> --name <name-vN> --review <review.json> [--takes <dir>] [--venv <dir>] [--video [--backgrounds <dir>] [--brand <dir>]]",
    ])
  if (!/^[\w.-]+$/u.test(name)) fail([`--name ${name}: letters, digits, . - _`])
  const root = resolve(here(work))
  const repo = repoAround(root)
  if (repo !== null)
    fail([
      `--work ${root} is inside the git work tree ${repo}: the owner's voice is never kept in a repo`,
    ])
  const episodePath = here(episode)
  const scriptPath = here(script)
  const parsed = await readAs(EpisodeSchema, episodePath)
  const takesFrom = values.takes === undefined ? null : here(values.takes)
  if (parsed.takes.length > 0 && takesFrom === null)
    fail([
      "the episode names takes of the owner's: say where they are, --takes",
    ])
  const recorded = parsed.takes.map((take) => ({
    name: `${take}.m4a`,
    from: join(takesFrom ?? "", `${take}.m4a`),
  }))
  const untaken = recorded.filter((take) => !existsSync(take.from))
  if (untaken.length > 0) fail(untaken.map((take) => `no take at ${take.from}`))
  const { turns } = await readAs(ScriptSchema, scriptPath)
  const spans: Array<Extract<Turn, { who: "mo" }>> = []
  const lines = turns.flatMap((row): ReadonlyArray<Line> => {
    if ("chapter" in row) return []
    if (row.who === "mo") {
      if (!parsed.takes.includes(row.take))
        fail([`${id(row.n)}: ${row.take} isn't one of the episode's takes`])
      const again = spans.find(
        (s) => s.take === row.take && s.fromMs < row.toMs && row.fromMs < s.toMs
      )
      if (again !== undefined)
        fail([
          `${id(row.n)}: it plays a part of ${row.take} that ${id(again.n)} plays`,
        ])
      spans.push(row)
      return []
    }
    return [{ id: id(row.n), voice: EXPLAINER_CAST[row.who], said: row.said }]
  })
  // Before a line is voiced: the video stage would refuse it at the end.
  const said = turns.filter((row) => !("chapter" in row)).length
  if (said > CONVERSATION_POLICY.turnsMost)
    fail([
      `${String(said)} turns: a conversation holds at most ${String(CONVERSATION_POLICY.turnsMost)}`,
    ])
  // So would a card whose file isn't there, or footage with no folder to find it in.
  if (values.video) {
    const missing = turns.flatMap((row) => {
      if ("chapter" in row || row.card === undefined) return []
      const { card } = row
      if (card.kind === "pic" || card.kind === "promo")
        return values.backgrounds === undefined
          ? [`${id(row.n)}: ${card.kind}("${card.name}") needs --backgrounds`]
          : []
      if (!("source" in card)) return []
      const at = resolve(dirname(scriptPath), card.source)
      const file = card.kind === "walk" ? join(at, "walk.json") : at
      return existsSync(file)
        ? []
        : [`${id(row.n)}: no ${card.kind} at ${file}`]
    })
    if (missing.length > 0) fail(missing)
    // And a script the characters can't be staged over (C2966).
    const folded = foldChapters(turns)
    const staged = stageScript(folded.turns, folded.chapters, true)
    if (staged.problems.length > 0)
      fail(["It can't be staged:", ...staged.problems])
  }
  // A script that plays takes, run with no review yet, is heard first: that is
  // what its review reads. Any other is refused here, before anything is made.
  const speech = turns.flatMap((row) => ("chapter" in row ? [] : [row]))
  const hearFirst = values.review === undefined && parsed.takes.length > 0
  const cleared = hearFirst ? null : await reviewed(values.review, speech)
  const owners = lines.some((l) => l.voice === "owner")
  if (owners && !hearFirst && !process.env["DRIVE_SA_KEY_B64"])
    fail(["a line in the owner's voice needs DRIVE_SA_KEY_B64 set"])

  await mkdir(root, { recursive: true })
  const venv = here(
    values.venv ?? join(homedir(), ".cache", "some-ui", "essay-voice")
  )
  const python = pythonOf(venv, PINS.chatterbox)
  const voicer = join(VOICER, "essay_voice.py")
  // Before a line is voiced, so a take that can't be heard is known first. The recorder reads each take's hearing from the folder beside the takes.
  const takes = join(root, "takes")
  const hearings = join(root, "work")
  await mkdir(takes, { recursive: true })
  for (const { name: file, from } of recorded)
    await copyFile(from, join(takes, file))
  if (parsed.takes.length > 0)
    run(python, [
      "-I",
      voicer,
      "hear",
      "--takes",
      takes,
      "--names",
      parsed.takes.join(","),
      "--out",
      hearings,
      "--whisper",
      EXPLAINER_VOICING.whisper,
    ])
  if (parsed.takes.length > 0)
    console.log(`the takes' hearings, for review:essay --heard: ${hearings}`)
  for (const { n, take, fromMs, toMs, shown, point } of spans) {
    const { words } = await readAs(
      HeardSchema,
      join(hearings, `${take}.heard.json`)
    )
    const heard = spanWords(words, { fromMs, toMs }).map((w) => w.text)
    if (heard.length === 0)
      fail([
        `${id(n)}: nothing is said in ${take} from ${String(fromMs)} to ${String(toMs)} ms`,
      ])
    // What a span with no `shown` words says is known only now.
    if (
      values.video &&
      shown === undefined &&
      point?.on !== undefined &&
      pointedWord(heard, point.on) === -1
    )
      fail([unsaidPoint(id(n), point.on)])
  }
  const review = cleared ?? (await reviewed(values.review, speech))
  const reviewFile = join(root, `${name}.review.json`)
  await writeFile(reviewFile, `${JSON.stringify(review, null, 1)}\n`)
  const out = join(root, "lines")
  await sayLines(lines, { python, venv, root, out })

  // The recorder keeps a turn it has already laid, so it starts afresh
  // each time: a line said again is laid again.
  const podcast = join(root, "podcast")
  await rm(podcast, { recursive: true, force: true })
  run("pnpm", [
    "exec",
    "tsx",
    RECORDER,
    "--episode",
    episodePath,
    "--script",
    scriptPath,
    "--takes",
    takes,
    "--lines",
    out,
    "--out",
    podcast,
    "--stage",
    "podcast",
    "--review",
    reviewFile,
  ])
  const mp3 = join(root, `${name}.mp3`)
  run("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    join(podcast, "podcast.wav"),
    "-ac",
    "1",
    "-c:a",
    "libmp3lame",
    "-b:a",
    `${String(EXPLAINER_VOICING.mp3Kbps)}k`,
    mp3,
  ])
  console.log(`wrote ${mp3}`)
  if (!values.video) return
  run("pnpm", ["run", "build:stage"])
  run("pnpm", [
    "exec",
    "tsx",
    RECORDER,
    "--episode",
    episodePath,
    "--script",
    scriptPath,
    "--out",
    podcast,
    "--stage",
    "video",
    "--guide",
    "--dist",
    "out/stage",
    ...(values.backgrounds === undefined
      ? []
      : ["--backgrounds", here(values.backgrounds)]),
    ...(values.brand === undefined ? [] : ["--brand", here(values.brand)]),
  ])
  const mp4 = join(root, `${name}.mp4`)
  await rename(join(podcast, "landscape.mp4"), mp4)
  const srt = join(root, `${name}.srt`)
  await rename(join(podcast, "landscape.srt"), srt)
  console.log(`wrote ${mp4} and ${srt}`)
}

await runCommand(main)
