/**
 * The livestream source's runner (#3969), on the owner's computer only: the
 * raw recording, its frames, its words and the evidence never leave it
 * (the owner's decision 1 on #3969). Two commands:
 *
 *   pnpm --filter @some-ui/video-render stream index <recording> --out <dir> [--model small.en] [--every 10]
 *   pnpm --filter @some-ui/video-render stream cut <recording> --setup <setup.json> --from <h:mm:ss> --to <h:mm:ss> --out <dir> [--index <dir>]
 *
 * `index` splits each audio track out, hears it with a local Whisper
 * (`whisper-ctranslate2`), finds the scene cuts (`scenedetect`) and reads a
 * frame every `--every` seconds (`tesseract`), into `index.json` and a
 * readable `index.md`. `cut` redacts one span (`./stream-redaction`): it
 * samples a frame each second, reads it, plans the blurs and mutes, and
 * writes `cut.mp4` only when the span is cleared, then reads the cut again
 * and deletes it if anything the checklist covers can still be read (LSR3).
 * Either way it writes `evidence.json` (`stream.redaction/1`) beside it.
 *
 * `setup.json` is the owner's and stays with the recording: the regions of
 * their layout, their private terms and app chrome (`./stream-scan`), and
 * who each audio track is (`tracks`, e.g. `["owner", "agents"]`).
 *
 * Needs `ffmpeg`, `ffprobe`, `tesseract`, `scenedetect` and
 * `whisper-ctranslate2` on the path; Windows and Linux alike.
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, existsSync, readFileSync } from "node:fs"
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { basename, join, resolve } from "node:path"
import { pipeline } from "node:stream/promises"
import { parseArgs } from "node:util"

import { z } from "zod"

import { heardWords, ocrLines, sceneList, type StreamWord } from "./stream-read"
import {
  blockedText,
  cleared,
  redact,
  redactionFilter,
  STREAM_EVIDENCE_SCHEMA,
  STREAM_REDACTION_POLICY,
  type Frame,
  type Sample,
  type StreamEvidence,
} from "./stream-redaction"
import { findsInFrame } from "./stream-scan"

const BoxSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

/** The owner's setup for one recording, on their computer. */
const SetupSchema = z.strictObject({
  regions: z.strictObject({
    phone: BoxSchema.optional(),
    records: z.array(BoxSchema).optional(),
  }),
  terms: z.array(z.string()),
  chrome: z.array(z.string()),
  tracks: z.array(z.string().min(1)).min(1),
})

/** A run that stops, and why, in the owner's words. */
class Refused extends Error {}

const fail = (lines: ReadonlyArray<string>): never => {
  throw new Refused(lines.join("\n"))
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

const run = (cmd: string, args: ReadonlyArray<string>): string =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  })

/** `h:mm:ss`, `mm:ss` or seconds, as ms. */
export function clockMs(text: string): number | null {
  const parts = text.split(":").map(Number)
  if (parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0))
    return null
  return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0) * 1000)
}

const seconds = (ms: number): string => (ms / 1000).toFixed(3)

/** The recording's length, frame and audio tracks, from ffprobe. */
function probe(file: string): {
  readonly durationMs: number
  readonly frame: Frame
  readonly tracks: number
} {
  const raw: unknown = JSON.parse(
    run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=codec_type,width,height",
      "-of",
      "json",
      file,
    ])
  )
  const parsed = z
    .object({
      format: z.object({ duration: z.coerce.number() }),
      streams: z.array(
        z.object({
          codec_type: z.string(),
          width: z.number().optional(),
          height: z.number().optional(),
        })
      ),
    })
    .parse(raw)
  const video = parsed.streams.find((s) => s.codec_type === "video")
  if (video?.width === undefined || video.height === undefined)
    return fail([`${file}: it has no picture`])
  return {
    durationMs: Math.round(parsed.format.duration * 1000),
    frame: { width: video.width, height: video.height },
    tracks: parsed.streams.filter((s) => s.codec_type === "audio").length,
  }
}

/** One frame every `everyMs` from `fromMs` to `toMs` of `file`, as PNGs in `dir`, with their times. */
async function frames(
  file: string,
  fromMs: number,
  toMs: number,
  everyMs: number,
  dir: string
): Promise<ReadonlyArray<{ readonly atMs: number; readonly png: string }>> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  run("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    seconds(fromMs),
    "-to",
    seconds(toMs),
    "-i",
    file,
    "-vf",
    `fps=1000/${String(everyMs)}:round=down`,
    join(dir, "%07d.png"),
  ])
  const pngs = (await readdir(dir)).filter((f) => f.endsWith(".png")).sort()
  return pngs.map((png, i) => ({
    atMs: fromMs + i * everyMs,
    png: join(dir, png),
  }))
}

/**
 * The frame just before `atMs` (the recording's last, when the span runs to
 * its end), which a sample a second apart can fall short of.
 */
function lastFrame(
  file: string,
  atMs: number,
  png: string
): { readonly atMs: number; readonly png: string } {
  const at = Math.max(0, atMs - 100)
  run("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    seconds(at),
    "-i",
    file,
    "-frames:v",
    "1",
    png,
  ])
  return { atMs: at, png }
}

/**
 * What tesseract reads off a PNG, by its default threshold and by Sauvola's
 * (which reads dark text on a mid-gray banner the default loses), every
 * line of both, since a find in either counts; null when either pass fails.
 */
function read(png: string): ReturnType<typeof ocrLines> | null {
  try {
    return [0, 2].flatMap((method) =>
      ocrLines(
        run("tesseract", [
          png,
          "stdout",
          "--psm",
          "11",
          "-c",
          `thresholding_method=${String(method)}`,
          "tsv",
        ])
      )
    )
  } catch {
    return null
  }
}

/** Each track's words, heard by a local Whisper, on the recording's clock. */
function hear(
  file: string,
  tracks: number,
  model: string,
  work: string,
  span: { readonly fromMs: number; readonly toMs: number } | null
): ReadonlyArray<StreamWord> {
  return Array.from({ length: tracks }, (_, k) => {
    const wav = join(work, `track-${String(k)}.wav`)
    run("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      ...(span === null
        ? []
        : ["-ss", seconds(span.fromMs), "-to", seconds(span.toMs)]),
      "-i",
      file,
      "-map",
      `0:a:${String(k)}`,
      "-ac",
      "1",
      "-ar",
      "16000",
      wav,
    ])
    run("whisper-ctranslate2", [
      wav,
      "--model",
      model,
      "--word_timestamps",
      "True",
      "--output_format",
      "json",
      "--output_dir",
      work,
      "--vad_filter",
      "True",
    ])
    const raw: unknown = JSON.parse(
      readFileSync(join(work, `track-${String(k)}.json`), "utf8")
    )
    const words = heardWords(raw, k, span?.fromMs ?? 0)
    return words ?? fail([`track ${String(k)}: Whisper wrote no words`])
  })
    .flat()
    .sort((a, b) => a.startMs - b.startMs)
}

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${String(h)}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
}

/** Words heard as runs by one track: a line each for `index.md`. */
function said(
  words: ReadonlyArray<StreamWord>,
  names: ReadonlyArray<string>
): ReadonlyArray<{ readonly atMs: number; readonly line: string }> {
  const out: Array<{ atMs: number; who: number; words: Array<string> }> = []
  for (const w of words) {
    const last = out.at(-1)
    if (last?.who === w.track) last.words.push(w.text)
    else out.push({ atMs: w.startMs, who: w.track, words: [w.text] })
  }
  return out.map((r) => ({
    atMs: r.atMs,
    line: `${names[r.who] ?? `track ${String(r.who)}`}: ${r.words.join(" ")}`,
  }))
}

async function index(file: string, out: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      out: { type: "string" },
      model: { type: "string", default: "small.en" },
      every: { type: "string", default: "10" },
      setup: { type: "string" },
    },
  })
  const every = Number(values.every) * 1000
  const facts = probe(file)
  const work = join(out, "work")
  await mkdir(work, { recursive: true })
  const setup =
    values.setup === undefined
      ? null
      : SetupSchema.parse(JSON.parse(await readFile(values.setup, "utf8")))
  const names = setup?.tracks ?? []
  say(`hearing ${String(facts.tracks)} track(s)…`)
  const words = hear(file, facts.tracks, values.model, work, null)
  say("finding scenes…")
  run("scenedetect", [
    "-i",
    file,
    "-o",
    work,
    "-q",
    "detect-adaptive",
    "list-scenes",
    "-f",
    "scenes.csv",
  ])
  const scenes = sceneList(await readFile(join(work, "scenes.csv"), "utf8"))
  say("reading frames…")
  const shot = await frames(
    file,
    0,
    facts.durationMs,
    every,
    join(work, "frames")
  )
  const seen = shot.map(({ atMs, png }) => ({
    atMs,
    lines: (read(png) ?? []).map((l) => l.words.map((w) => w.text).join(" ")),
  }))
  await rm(join(work, "frames"), { recursive: true, force: true })
  await writeFile(
    join(out, "index.json"),
    `${JSON.stringify({ schema: "stream.index/1", recording: basename(file), ...facts, names, words, scenes, frames: seen })}\n`
  )
  const events = [
    ...scenes.map((s) => ({ atMs: s.startMs, line: "— scene —" })),
    ...said(words, names),
    ...seen.map((f) => ({
      atMs: f.atMs,
      line: `[screen] ${f.lines.slice(0, 6).join(" | ")}`,
    })),
  ].sort((a, b) => a.atMs - b.atMs)
  await writeFile(
    join(out, "index.md"),
    `# ${basename(file)}\n\n${events.map((e) => `- ${clock(e.atMs)} ${e.line}`).join("\n")}\n`
  )
  say(`wrote ${join(out, "index.md")}`)
}

async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256")
  await pipeline(createReadStream(file), hash)
  return hash.digest("hex")
}

async function cut(file: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      setup: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      out: { type: "string" },
      index: { type: "string" },
      model: { type: "string", default: "small.en" },
    },
  })
  const fromMs = clockMs(values.from ?? "")
  const toMs = clockMs(values.to ?? "")
  if (values.setup === undefined || values.out === undefined)
    return fail(["cut takes --setup and --out"])
  if (fromMs === null || toMs === null || toMs <= fromMs)
    return fail(["cut takes --from and --to, the end after the start"])
  const setup = SetupSchema.parse(
    JSON.parse(await readFile(values.setup, "utf8"))
  )
  const out = resolve(values.out)
  const work = join(out, "work")
  await mkdir(work, { recursive: true })
  const facts = probe(file)
  const span = { fromMs, toMs: Math.min(toMs, facts.durationMs) }
  const { sampleEveryMs } = STREAM_REDACTION_POLICY
  const edge = {
    fromMs: Math.max(0, span.fromMs - sampleEveryMs),
    toMs: Math.min(facts.durationMs, span.toMs + sampleEveryMs),
  }
  say("reading the span's frames…")
  const shots = [
    ...(await frames(
      file,
      edge.fromMs,
      edge.toMs,
      sampleEveryMs,
      join(work, "frames")
    )),
    lastFrame(file, edge.toMs, join(work, "frames", "last.png")),
  ]
  const samples: Array<Sample> = shots.map(({ atMs, png }) => {
    const lines = read(png)
    return lines === null ? { atMs, read: false } : { atMs, read: true, lines }
  })
  say("hearing the span…")
  const heard =
    values.index === undefined
      ? hear(file, facts.tracks, values.model, work, edge)
      : z
          .object({
            words: z.array(
              z.object({
                text: z.string(),
                startMs: z.number(),
                endMs: z.number(),
              })
            ),
          })
          .parse(
            JSON.parse(await readFile(join(values.index, "index.json"), "utf8"))
          ).words
  const own = { terms: setup.terms, chrome: setup.chrome }
  const r = redact(span, samples, heard, setup.regions, own, facts.frame)
  const evidence = async (
    recheck: ReadonlyArray<string>
  ): Promise<StreamEvidence> => ({
    schema: STREAM_EVIDENCE_SCHEMA,
    recording: { file: basename(file), sha256: await sha256(file) },
    span,
    samples: samples.map((s) => ({
      atMs: s.atMs,
      read: s.read,
      lines: s.read
        ? s.lines.map((l) => l.words.map((w) => w.text).join(" "))
        : [],
    })),
    blurs: [...r.blurs],
    mutes: [...r.mutes],
    blocked: r.blocked.map(blockedText),
    cleared: cleared(r) && recheck.length === 0,
    recheck: [...recheck],
  })
  const write = async (e: StreamEvidence): Promise<void> => {
    await writeFile(
      join(out, "evidence.json"),
      `${JSON.stringify(e, null, 2)}\n`
    )
  }
  if (!cleared(r)) {
    await write(await evidence([]))
    return fail(["The span can't be cleared:", ...r.blocked.map(blockedText)])
  }
  const audio =
    facts.tracks > 1
      ? `${Array.from({ length: facts.tracks }, (_, k) => `[0:a:${String(k)}]`).join("")}amix=inputs=${String(facts.tracks)}:normalize=0[mix];\n`
      : ""
  const graph = join(work, "redaction.txt")
  await writeFile(
    graph,
    audio + redactionFilter(r, facts.tracks > 1 ? "mix" : "0:a")
  )
  const video = join(out, "cut.mp4")
  say(
    `cutting with ${String(r.blurs.length)} blur(s) and ${String(r.mutes.length)} mute(s)…`
  )
  run("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    seconds(span.fromMs),
    "-to",
    seconds(span.toMs),
    "-i",
    file,
    "-filter_complex_script",
    graph,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    video,
  ])
  say("reading the cut again…")
  const again = await frames(
    video,
    0,
    span.toMs - span.fromMs,
    sampleEveryMs,
    join(work, "recheck")
  )
  const recheck = again.flatMap(({ atMs, png }) => {
    const lines = read(png)
    if (lines === null)
      return [`the cut's frame at ${seconds(atMs)} s could not be read`]
    return findsInFrame(lines, {}, { terms: setup.terms, chrome: [] }).map(
      (f) => `at ${seconds(atMs)} s a ${f.kind} can still be read`
    )
  })
  await rm(join(work, "frames"), { recursive: true, force: true })
  await rm(join(work, "recheck"), { recursive: true, force: true })
  await write(await evidence(recheck))
  if (recheck.length > 0) {
    await rm(video, { force: true })
    return fail([
      "The cut still shows what it mustn't, so it was deleted:",
      ...recheck,
    ])
  }
  say(`cleared: ${video}`)
}

async function main(): Promise<void> {
  const [command, file] = process.argv.slice(2)
  if (file === undefined || !existsSync(file))
    return fail(["usage: stream <index|cut> <recording> …"])
  if (command === "index") {
    const out = process.argv[process.argv.indexOf("--out") + 1]
    if (out === undefined || !process.argv.includes("--out"))
      return fail(["index takes --out"])
    await mkdir(out, { recursive: true })
    return index(file, resolve(out))
  }
  if (command === "cut") return cut(file)
  return fail([`${String(command)}: the commands are index and cut`])
}

await main().catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
  process.exitCode = 1
})
