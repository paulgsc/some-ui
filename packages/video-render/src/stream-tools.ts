/**
 * The tools the livestream source runs on the owner's computer (#3969):
 * ffmpeg and ffprobe, Tesseract, PySceneDetect and a local Whisper
 * (`whisper-ctranslate2`), each through `runTool` (`./node`): its arguments
 * a list, never a shell, and a missing tool named. What they write is read
 * by `./stream-read`; `./stream-cli` decides what to run.
 */

import { existsSync } from "node:fs"
import { mkdir, readFile, rm } from "node:fs/promises"
import { join } from "node:path"

import { nodePorts, runTool } from "./node"
import { fail } from "./refused"
import { STREAM_POLICY } from "./stream-policy"
import {
  changeTimes,
  heardWords,
  ocrLines,
  sceneList,
  type StreamScene,
  type StreamWord,
} from "./stream-read"
import { seconds, type Frame } from "./stream-redaction"
import type { Box, OcrLine } from "./stream-scan"

/** What a recording is: its length, frame and sound streams. */
export type Probed = {
  readonly durationMs: number
  readonly frame: Frame
  readonly tracks: number
}

/** The recording's length, frame and sound, refusing one without a picture or sound. */
export async function probe(file: string): Promise<Probed> {
  const facts = await nodePorts(process.cwd()).probe(file)
  if (facts === null) return fail(["the recording can't be read"])
  if (facts.width === 0 || facts.height === 0)
    return fail(["the recording has no picture"])
  const tracks = facts.audioTracks ?? 0
  if (tracks === 0) return fail(["the recording has no sound"])
  return {
    durationMs: facts.durationMs,
    frame: { width: facts.width, height: facts.height },
    tracks,
  }
}

/** The recording's SHA-256, read as a stream: a recording is gigabytes. */
export async function sha256(file: string): Promise<string> {
  const sum = await nodePorts(process.cwd()).sha256(file)
  return sum ?? fail(["the recording can't be read"])
}

/** Refuses a Tesseract older than `tesseractLeast`, which would skip the Sauvola read without a word. */
export async function checkTesseract(): Promise<void> {
  const ran = await runTool("tesseract", ["--version"], process.cwd())
  const said = `${ran.stdout.toString("utf8")}\n${ran.stderr}`
  const [major, minor] = (/tesseract\s+v?(\d+)\.(\d+)/iu.exec(said) ?? [])
    .slice(1)
    .map(Number)
  const [leastMajor, leastMinor] = STREAM_POLICY.tesseractLeast
  if (
    major === undefined ||
    minor === undefined ||
    major < leastMajor ||
    (major === leastMajor && minor < leastMinor)
  )
    return fail([
      `Tesseract ${String(leastMajor)}.${String(leastMinor)} or newer is needed`,
    ])
}

/** How a frame is read: the first read's way, and the second's, unlike it so the two don't share a blind spot. */
export type Reading = "first" | "second"

/** The ffmpeg arguments that write the one frame on screen at `atMs` of `file` to `png`, upscaled for the second reading. */
export const seekArgs = (
  file: string,
  atMs: number,
  png: string,
  reading: Reading
): ReadonlyArray<string> => [
  "-hide_banner",
  "-loglevel",
  "error",
  "-y",
  // Before the input, so the seek lands on the frame on screen at that time.
  "-ss",
  seconds(atMs),
  "-i",
  file,
  ...(reading === "second" ? ["-vf", "scale=iw*2:ih*2:flags=lanczos"] : []),
  "-frames:v",
  "1",
  png,
]

/**
 * The frame shown at each of `times` (ms) of `file`, as PNGs in `dir`: each
 * sought on its own (`seekArgs`), so the time it is labelled with is its
 * own. A time no frame was written for is left out, which the redaction
 * reads as a gap.
 */
export async function framesAt(
  file: string,
  times: ReadonlyArray<number>,
  dir: string,
  reading: Reading
): Promise<ReadonlyArray<{ readonly atMs: number; readonly png: string }>> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const out: Array<{ atMs: number; png: string }> = []
  for (const [i, atMs] of times.entries()) {
    const png = join(dir, `${String(i).padStart(7, "0")}.png`)
    await runTool("ffmpeg", seekArgs(file, atMs, png, reading), dir)
    if (existsSync(png)) out.push({ atMs, png })
  }
  return out
}

/** A line's boxes divided back from an upscaled frame to the recording's pixels. */
const scaledDown = (line: OcrLine, by: number): OcrLine => ({
  words: line.words.map((w) => ({
    ...w,
    box: {
      x: Math.floor(w.box.x / by),
      y: Math.floor(w.box.y / by),
      width: Math.ceil(w.box.width / by),
      height: Math.ceil(w.box.height / by),
    },
  })),
})

/**
 * What Tesseract reads off a PNG, every line of each pass, since a find in
 * either counts; null when a pass fails or prints no TSV. The first reading
 * passes its default threshold and Sauvola's over sparse text (which reads
 * dark text on a mid-gray banner the default loses); the second, over an
 * upscaled frame, reads it as one block and as sparse text, so it does not
 * share the first's blind spot. Boxes are the frame's own pixels.
 */
export async function readFrame(
  png: string,
  reading: Reading
): Promise<ReadonlyArray<OcrLine> | null> {
  const passes =
    reading === "first"
      ? [
          ["--psm", "11", "-c", "thresholding_method=0"],
          ["--psm", "11", "-c", "thresholding_method=2"],
        ]
      : [
          ["--psm", "6", "-c", "thresholding_method=2"],
          ["--psm", "11", "-c", "thresholding_method=0"],
        ]
  const scale = reading === "second" ? 2 : 1
  const out: Array<OcrLine> = []
  for (const pass of passes) {
    const ran = await runTool(
      "tesseract",
      [png, "stdout", ...pass, "tsv"],
      process.cwd()
    )
    const lines = ran.ok ? ocrLines(ran.stdout.toString("utf8")) : null
    if (lines === null) return null
    out.push(...lines.map((l) => scaledDown(l, scale)))
  }
  return out
}

/**
 * Every sound stream of `file` mixed and heard by a local Whisper `model`,
 * on the file's clock; null when Whisper wrote nothing readable, or a
 * segment it heard gave no words.
 */
export async function hear(
  file: string,
  tracks: number,
  model: string,
  work: string
): Promise<ReadonlyArray<StreamWord> | null> {
  await mkdir(work, { recursive: true })
  const wav = join(work, "sound.wav")
  const mixed = await runTool(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      file,
      ...(tracks > 1
        ? [
            "-filter_complex",
            `${Array.from({ length: tracks }, (_, k) => `[0:a:${String(k)}]`).join("")}amix=inputs=${String(tracks)}:normalize=0[a]`,
            "-map",
            "[a]",
          ]
        : ["-map", "0:a:0"]),
      "-ac",
      "1",
      "-ar",
      "16000",
      wav,
    ],
    work
  )
  if (!mixed.ok) return null
  const ran = await runTool(
    "whisper-ctranslate2",
    [
      wav,
      "--model",
      model,
      "--word_timestamps",
      "True",
      "--output_format",
      "json",
      "--output_dir",
      work,
    ],
    work
  )
  if (!ran.ok) return null
  const raw: unknown = JSON.parse(
    await readFile(join(work, "sound.json"), "utf8")
  )
  return heardWords(raw)
}

/**
 * The filter that scores where the picture changes: the `webcam` box painted
 * black first, so the owner moving on camera never scores as a change.
 */
export function changeFilter(webcam: Box | undefined): string {
  const { threshold } = STREAM_POLICY.sceneChange
  const still =
    webcam === undefined
      ? ""
      : `drawbox=x=${String(webcam.x)}:y=${String(webcam.y)}:w=${String(webcam.width)}:h=${String(webcam.height)}:color=black:t=fill,`
  return `${still}select='gt(scene\\,${String(threshold)})',metadata=print:key=lavfi.scene_score`
}

/**
 * Where the picture of `file` changes between `fromMs` and `toMs`, by
 * ffmpeg's scene score (`sceneChange`): extra times to read a frame at, so
 * a flash or a scroll between the once-a-second samples is read too; null
 * when ffmpeg failed.
 */
export async function pictureChanges(
  file: string,
  fromMs: number,
  toMs: number,
  webcam: Box | undefined,
  work: string
): Promise<ReadonlyArray<number> | null> {
  const { mostPerSecond } = STREAM_POLICY.sceneChange
  const ran = await runTool(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-ss",
      seconds(fromMs),
      "-to",
      seconds(toMs),
      "-i",
      file,
      "-an",
      "-vf",
      changeFilter(webcam),
      "-f",
      "null",
      "-",
    ],
    work
  )
  return ran.ok ? changeTimes(ran.stderr, fromMs, mostPerSecond) : null
}

/** The recording's scenes, by PySceneDetect's adaptive detector; null when it failed. */
export async function scenes(
  file: string,
  work: string
): Promise<ReadonlyArray<StreamScene> | null> {
  const ran = await runTool(
    "scenedetect",
    [
      "-i",
      file,
      "-o",
      work,
      "-q",
      "detect-adaptive",
      "list-scenes",
      "-f",
      "scenes.csv",
    ],
    work
  )
  return ran.ok
    ? sceneList(await readFile(join(work, "scenes.csv"), "utf8"))
    : null
}

/** Cuts `span` of `file` to `out` through the filter graph in `graph` (its video `[v]`, its sound `[a]`); whether it was written. */
export async function cutThrough(
  file: string,
  span: { readonly fromMs: number; readonly toMs: number },
  graph: string,
  out: string,
  work: string
): Promise<boolean> {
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
    // Nothing of the recording's own: no title, no OBS chapter markers.
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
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
  // `-filter_complex_script`, which an older one (6) alone knows; only an
  // ffmpeg that doesn't know the option is tried the old way.
  const ran = await runTool("ffmpeg", args(["-/filter_complex", graph]), work)
  if (ran.ok) return true
  if (!/unrecognized option|option not found/iu.test(ran.stderr)) return false
  const old = await runTool(
    "ffmpeg",
    args(["-filter_complex_script", graph]),
    work
  )
  return old.ok
}
