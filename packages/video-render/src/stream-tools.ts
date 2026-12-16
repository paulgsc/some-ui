/**
 * The tools the livestream source runs on the owner's computer (#3969):
 * ffmpeg and ffprobe, Tesseract, PySceneDetect and a local Whisper
 * (`whisper-ctranslate2`). Each is called with its arguments as a list,
 * never through a shell, so a path with spaces or backslashes (a Windows
 * `My Videos` folder) reaches it whole. What they write is read by
 * `./stream-read`; `./stream-cli` decides what to run.
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, existsSync } from "node:fs"
import { mkdir, readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { pipeline } from "node:stream/promises"

import { z } from "zod"

import type { Parsed } from "./cut-list"
import {
  heardWords,
  ocrLines,
  sceneList,
  type StreamScene,
  type StreamWord,
} from "./stream-read"
import type { Frame } from "./stream-redaction"
import type { OcrLine } from "./stream-scan"

const run = (cmd: string, args: ReadonlyArray<string>): string =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  })

const seconds = (ms: number): string => (ms / 1000).toFixed(3)

/** What ffprobe says of a recording: its length, frame and audio tracks. */
export type Probed = {
  readonly durationMs: number
  readonly frame: Frame
  readonly tracks: number
}

const ProbeSchema = z.object({
  format: z.object({ duration: z.coerce.number() }),
  streams: z.array(
    z.object({
      codec_type: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
    })
  ),
})

/** The recording's length, frame and audio tracks, or why it has none. */
export function probe(file: string): Parsed<Probed> {
  const parsed = ProbeSchema.safeParse(
    JSON.parse(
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
  )
  if (!parsed.success) return { ok: false, problems: [`${file}: unreadable`] }
  const video = parsed.data.streams.find((s) => s.codec_type === "video")
  const tracks = parsed.data.streams.filter((s) => s.codec_type === "audio")
  if (video?.width === undefined || video.height === undefined)
    return { ok: false, problems: [`${file}: it has no picture`] }
  if (tracks.length === 0)
    return { ok: false, problems: [`${file}: it has no sound`] }
  return {
    ok: true,
    value: {
      durationMs: Math.round(parsed.data.format.duration * 1000),
      frame: { width: video.width, height: video.height },
      tracks: tracks.length,
    },
  }
}

/**
 * The frame shown at each of `times` (ms) of `file`, as PNGs in `dir`: each
 * sought on its own, so the frame is the one on screen at that time and the
 * time it is labelled with is its own. A time no frame was written for is
 * left out, which the redaction reads as a gap.
 */
export async function framesAt(
  file: string,
  times: ReadonlyArray<number>,
  dir: string
): Promise<ReadonlyArray<{ readonly atMs: number; readonly png: string }>> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  return times.flatMap((atMs, i) => {
    const png = join(dir, `${String(i).padStart(7, "0")}.png`)
    try {
      run("ffmpeg", [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        seconds(atMs),
        "-i",
        file,
        "-frames:v",
        "1",
        png,
      ])
      // Past the last frame ffmpeg writes nothing: no sample, a gap.
      return existsSync(png) ? [{ atMs, png }] : []
    } catch {
      return []
    }
  })
}

/**
 * What Tesseract reads off a PNG, by its default threshold and by Sauvola's
 * (which reads dark text on a mid-gray banner the default loses), every
 * line of both, since a find in either counts; null when a pass fails.
 */
export function readFrame(png: string): ReadonlyArray<OcrLine> | null {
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

/**
 * Each audio track's words, heard by a local Whisper, on the recording's
 * clock; `span` hears only that part. Null when Whisper wrote nothing it
 * could read for a track, which the redaction reads as no hearing.
 */
export async function hear(
  file: string,
  tracks: number,
  model: string,
  work: string,
  span: { readonly fromMs: number; readonly toMs: number } | null
): Promise<ReadonlyArray<StreamWord> | null> {
  await mkdir(work, { recursive: true })
  const all: Array<StreamWord> = []
  for (let k = 0; k < tracks; k++) {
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
    ])
    const raw: unknown = JSON.parse(
      await readFile(join(work, `track-${String(k)}.json`), "utf8")
    )
    const words = heardWords(raw, k, span?.fromMs ?? 0)
    if (words === null) return null
    all.push(...words)
  }
  return all.sort((a, b) => a.startMs - b.startMs)
}

/** The recording's scenes, by PySceneDetect's adaptive detector. */
export async function scenes(
  file: string,
  work: string
): Promise<ReadonlyArray<StreamScene>> {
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
  return sceneList(await readFile(join(work, "scenes.csv"), "utf8"))
}

/** A file's SHA-256, read as a stream: a recording is gigabytes. */
export async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256")
  await pipeline(createReadStream(file), hash)
  return hash.digest("hex")
}

/** Cuts `span` of `file` to `out` through the filter graph in `graph` (its video `[v]`, its sound `[a]`). */
export function cutThrough(
  file: string,
  span: { readonly fromMs: number; readonly toMs: number },
  graph: string,
  out: string
): void {
  const args = (graphArgs: ReadonlyArray<string>): ReadonlyArray<string> => [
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
    ...graphArgs,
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
    "-f",
    "mp4",
    out,
  ]
  // ffmpeg 7 reads a graph from a file as `-/filter_complex`, and deprecates
  // `-filter_complex_script`, which an older one (6) alone knows.
  try {
    run("ffmpeg", args(["-/filter_complex", graph]))
  } catch (e) {
    // Only an ffmpeg that doesn't know the option is tried the old way; any
    // other failure (a full disk) is the cut's.
    const told = e instanceof Error && "stderr" in e ? String(e.stderr) : ""
    if (!/unrecognized option|option not found/iu.test(told)) throw e
    run("ffmpeg", args(["-filter_complex_script", graph]))
  }
}
