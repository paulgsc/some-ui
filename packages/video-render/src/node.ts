/**
 * The renderer's ports on Node: ffmpeg and ffprobe from `PATH`, the file
 * system, all inside one video's folder.
 */

import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { basename, dirname, join, resolve as resolvePath } from "node:path"
import { fileURLToPath } from "node:url"
import { z } from "zod"

import { parseCutList } from "./cut-list"
import type { Parsed } from "./cut-list"
import { parseFormat } from "./format"
import type { Format } from "./format"
import type { Mailbox } from "./mailbox"
import { MUSIC_BED, musicBedWav } from "./music-bed"
import { RNNOISE_MODEL } from "./owner-takes"
import type { SourceFacts } from "./plan"
import { DEFAULT_POLICY } from "./policy"
import { fail, Refused } from "./refused"
import { render } from "./render"
import type { Ports, Rendered, RenderOptions } from "./render"
import { parseSeries, versionFile, versionOfFile } from "./series"
import type { Series } from "./series"
import {
  stepCache,
  withCachedBurnIns,
  withCachedCompositions,
  withCachedFfmpeg,
} from "./step-cache"

export type Ran = {
  readonly ok: boolean
  readonly stdout: Buffer
  readonly stderr: string
}

/** The tools the renderer and the livestream runner (`./stream-tools`) call. */
export type Tool =
  | "ffmpeg"
  | "ffprobe"
  | "tesseract"
  | "scenedetect"
  | "whisper-ctranslate2"

/**
 * Runs one tool with its arguments as a list, never through a shell, so a
 * path with spaces reaches it whole; a tool that isn't installed fails
 * saying so.
 */
export function runTool(
  cmd: Tool,
  args: ReadonlyArray<string>,
  cwd: string
): Promise<Ran> {
  return new Promise((done, fail) => {
    execFile(
      cmd,
      [...args],
      { cwd, encoding: "buffer", maxBuffer: 256 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && "code" in error && error.code === "ENOENT") {
          fail(new Refused(`${cmd} isn't installed, or isn't on PATH`))
          return
        }
        done({ ok: !error, stdout, stderr: stderr.toString("utf8") })
      }
    )
  })
}

/** The JSON ffprobe prints, or null when it printed something else. */
function json<T>(schema: z.ZodType<T>, out: Buffer): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(out.toString("utf8")))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const number = z.coerce.number().refine(Number.isFinite)

const ProbeSchema = z.object({
  streams: z
    .array(
      z.object({
        codec_type: z.string(),
        width: z.number().optional(),
        height: z.number().optional(),
      })
    )
    .default([]),
  format: z.object({ duration: number.optional() }).default({}),
})

const FramesSchema = z.object({
  streams: z
    .array(z.object({ nb_read_frames: number, avg_frame_rate: z.string() }))
    .min(1),
})

/**
 * A file's length when its container doesn't say, as a phone's recorded
 * WebM doesn't: its audio's length once decoded, or its frames counted. A
 * still image counts one frame.
 */
async function decodedMs(
  file: string,
  hasAudio: boolean,
  cwd: string
): Promise<number | null> {
  if (hasAudio) {
    const ran = await runTool(
      "ffmpeg",
      [
        "-v",
        "error",
        "-nostdin",
        "-i",
        file,
        "-f",
        "s16le",
        "-ac",
        "1",
        "-ar",
        "8000",
        "-",
      ],
      cwd
    )
    return ran.ok ? Math.round(ran.stdout.length / 16) : null
  }
  const ran = await runTool(
    "ffprobe",
    [
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_read_frames,avg_frame_rate",
      "-of",
      "json",
      file,
    ],
    cwd
  )
  const stream = ran.ok ? json(FramesSchema, ran.stdout)?.streams[0] : null
  if (!stream) return null
  const [n, d] = stream.avg_frame_rate.split("/").map(Number)
  return n && d ? Math.round((stream.nb_read_frames * 1000 * d) / n) : 0
}

/** Where `RNNOISE_MODEL` is on this machine, for ffmpeg's `arnndn` to load (HISS1). */
export const rnnoiseModel = (): string =>
  fileURLToPath(new URL(`./${RNNOISE_MODEL.file}`, import.meta.url))

export function nodePorts(
  root: string
): Ports & Required<Pick<Ports, "readBytes" | "writeBytes">> {
  const at = (file: string): string => resolvePath(root, file)
  return {
    ffmpeg: async (call): Promise<{ ok: boolean; stderr: string }> => {
      const ran = await runTool("ffmpeg", call.args, root)
      return { ok: ran.ok, stderr: ran.stderr }
    },
    probe: async (file): Promise<SourceFacts | null> => {
      const ran = await runTool(
        "ffprobe",
        [
          "-v",
          "error",
          "-print_format",
          "json",
          "-show_format",
          "-show_streams",
          file,
        ],
        root
      )
      const info = ran.ok ? json(ProbeSchema, ran.stdout) : null
      if (!info) return null
      const video = info.streams.find((s) => s.codec_type === "video")
      const tracks = info.streams.filter((s) => s.codec_type === "audio").length
      const audio = tracks > 0
      const seconds = info.format.duration
      const durationMs =
        seconds === undefined
          ? await decodedMs(file, audio, root)
          : Math.round(seconds * 1000)
      if (durationMs === null) return null
      return {
        width: video?.width ?? 0,
        height: video?.height ?? 0,
        durationMs,
        audioTracks: tracks,
      }
    },
    sha256: (file) =>
      new Promise((done) => {
        const hash = createHash("sha256")
        createReadStream(at(file))
          .on("data", (chunk) => hash.update(chunk))
          .on("error", () => done(null))
          .on("end", () => done(hash.digest("hex")))
      }),
    mkdir: async (dir): Promise<void> => {
      await mkdir(at(dir), { recursive: true })
    },
    writeFile: (file, text) => writeFile(at(file), text),
    readBytes: async (file): Promise<Uint8Array | null> => {
      try {
        return new Uint8Array(await readFile(at(file)))
      } catch {
        return null
      }
    },
    writeBytes: (file, bytes) => writeFile(at(file), bytes),
    fileBytes: async (file): Promise<number | null> => {
      try {
        return (await stat(at(file))).size
      } catch {
        return null
      }
    },
    remove: async (file): Promise<void> => {
      await rm(at(file), { force: true })
    },
  }
}

export { keyOf, stepCache } from "./step-cache"
export type { StepCache } from "./step-cache"

/** ffmpeg's version line, the part of a step's key that names the tool. */
export async function ffmpegVersion(cwd: string): Promise<string> {
  const ran = await runTool("ffmpeg", ["-version"], cwd)
  return ran.stdout.toString("utf8").split("\n")[0] ?? ""
}

export const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(file, "utf8"))

/**
 * One version of a versioned file in `dir` (`v<n>.json`, `series.ts`): the
 * one asked for, or the newest when none is. Refuses a file that is
 * missing, unreadable, or another version than its name says.
 */
async function readVersioned<T extends { readonly version: number }>(
  dir: string,
  what: string,
  parse: (raw: unknown) => Parsed<T>,
  version?: number
): Promise<Parsed<T>> {
  const versions = (await readdir(dir).catch(() => []))
    .map(versionOfFile)
    .filter((v) => v !== null)
  const wanted = version ?? Math.max(0, ...versions)
  if (!versions.includes(wanted)) {
    return {
      ok: false,
      problems: [
        version === undefined
          ? `${dir} holds no version of a ${what}`
          : `${dir} holds no version ${version} of its ${what}`,
      ],
    }
  }
  let raw: unknown
  try {
    raw = await readJson(join(dir, versionFile(wanted)))
  } catch (e) {
    return {
      ok: false,
      problems: [`${versionFile(wanted)} can't be read: ${String(e)}`],
    }
  }
  const parsed = parse(raw)
  if (!parsed.ok)
    return {
      ok: false,
      problems: [`The ${what} can't be read:`, ...parsed.problems],
    }
  if (parsed.value.version !== wanted) {
    return {
      ok: false,
      problems: [
        `${versionFile(wanted)} says it is version ${parsed.value.version}`,
      ],
    }
  }
  return parsed
}

/** Where in home's brand folder the sound kit is kept (HYPER4, #2727). */
export const BRAND_SOUNDS = "sounds"

/**
 * Our synthesised bed (`MUSIC_BED`), written into `root` where `series`
 * pins it by its sum; whether it did. Needs no brand folder. It places
 * nothing else: without home's brand folder (`renderFolder` given no
 * `brand`), the series' other files, its sounds or a bed of the owner's
 * own, must already be in `root`, and the renderer refuses one that isn't.
 */
export async function placeOurBed(
  series: Series,
  root: string
): Promise<Parsed<boolean>> {
  const bed = series.music?.bed
  if (bed?.sha256 !== MUSIC_BED.sha256) return { ok: true, value: false }
  try {
    await mkdir(dirname(join(root, bed.file)), { recursive: true })
    await writeFile(join(root, bed.file), musicBedWav())
  } catch {
    return {
      ok: false,
      problems: [`the music bed: ${join(root, bed.file)} can't be written`],
    }
  }
  return { ok: true, value: true }
}

/**
 * The brand files a series version names, placed in a video's `root`. A
 * bed we synthesise (`MUSIC_BED`, pinned by its sum) is written here from
 * code, so home makes it itself and the owner lays nothing (#3476). Any
 * other file is copied from `brand`, home's folder of the owner's files
 * (`${STORAGE}/brand`, mounted read-only at `/brand`; never a
 * repository's): a bed of the owner's own from `brand` itself, each sound
 * of the kit from `brand/sounds`. Each is found by its file name and lands
 * where the series names it. Nothing copied is checked here: the renderer
 * checks each file against the series' sum, so a changed file is refused,
 * not used.
 */
export async function placeBrandFiles(
  series: Series,
  brand: string | undefined,
  root: string
): Promise<Parsed<{ readonly bed: boolean; readonly sounds: number }>> {
  const wanted: Array<{
    readonly what: string
    readonly from: string
    readonly to: string
  }> = []
  const bed = series.music?.bed
  const ours = bed?.sha256 === MUSIC_BED.sha256
  if (bed && !ours)
    wanted.push({
      what: "the music bed",
      from: basename(bed.file),
      to: bed.file,
    })
  for (const [sound, kit] of Object.entries(series.sounds)) {
    wanted.push({
      what: `the ${sound} sound`,
      from: join(BRAND_SOUNDS, basename(kit.file)),
      to: kit.file,
    })
  }
  // Refused before our bed is drawn, which takes seconds.
  if (wanted.length > 0 && brand === undefined) {
    return {
      ok: false,
      problems: [
        `The series names ${wanted.map((w) => w.what).join(", ")}, and no brand folder was given to hold them`,
      ],
    }
  }
  const placed = await placeOurBed(series, root)
  if (!placed.ok) return placed
  if (wanted.length === 0 || brand === undefined)
    return { ok: true, value: { bed: bed !== undefined, sounds: 0 } }
  const problems: Array<string> = []
  for (const w of wanted) {
    const from = join(brand, w.from)
    try {
      await mkdir(dirname(join(root, w.to)), { recursive: true })
      await copyFile(from, join(root, w.to))
    } catch {
      problems.push(`${w.what}: ${from} can't be read`)
    }
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    value: {
      bed: bed !== undefined,
      sounds: Object.keys(series.sounds).length,
    },
  }
}

/** One version of the series in `dir`, or the newest (`readVersioned`). */
export const readSeries = (
  dir: string,
  version?: number
): Promise<Parsed<Series>> => readVersioned(dir, "series", parseSeries, version)

/** One version of a show's format in `dir`, or the newest (`format.ts`). */
export const readFormat = (
  dir: string,
  version?: number
): Promise<Parsed<Format>> => readVersioned(dir, "format", parseFormat, version)

/**
 * Renders `<root>/cut-list.json` under the version of the series in
 * `seriesDir` it pins, the video's burn-ins drawn by `recordBurnIn` when
 * one is given, after `checkBurnIns` finds no two of them in one place.
 */
export async function renderFolder(
  root: string,
  seriesDir: string,
  options: RenderOptions &
    Partial<Pick<Ports, "recordBurnIn" | "checkBurnIns" | "compositions">> & {
      /**
       * Keep each ffmpeg step, each burn-in recorded and each composition
       * drawn under this folder,
       * relative to `root`, so a retry runs only what changed; held to
       * `policy.cacheBytes`.
       */
      readonly stepCacheDir?: string
      /** Where a step not kept, over the cache's budget, is said. */
      readonly warn?: (line: string) => void
      /** Where a step answered from the cache is said, by the file it wrote. */
      readonly hit?: (what: string) => void
      /**
       * Home's brand folder: the series' brand files are copied into `root`
       * from it first (`placeBrandFiles`). Without it, they must be there,
       * but for our own bed, which is written either way (`placeOurBed`).
       */
      readonly brand?: string
    }
): Promise<Rendered> {
  const cutList = parseCutList(await readJson(join(root, "cut-list.json")))
  if (!cutList.ok) {
    return {
      ok: false,
      problems: [
        "The cut list can't be rendered as written:",
        ...cutList.problems,
      ],
    }
  }
  const series = await readSeries(seriesDir, cutList.value.series.version)
  if (!series.ok) return series
  const {
    recordBurnIn,
    checkBurnIns,
    compositions,
    stepCacheDir,
    warn,
    hit,
    brand,
    ...rest
  } = options
  const placed =
    brand === undefined
      ? await placeOurBed(series.value, root)
      : await placeBrandFiles(series.value, brand, root)
  if (!placed.ok) return placed
  const own: Ports = {
    ...nodePorts(root),
    ...(recordBurnIn ? { recordBurnIn } : {}),
    ...(checkBurnIns ? { checkBurnIns } : {}),
    ...(compositions ? { compositions } : {}),
  }
  let version: Promise<string> | null = null
  const cache = stepCacheDir
    ? {
        ...stepCache(
          resolvePath(root, stepCacheDir),
          rest.policy ?? DEFAULT_POLICY,
          warn ??
            ((line): void => {
              process.stderr.write(`${line}\n`)
            })
        ),
        ...(hit ? { hit } : {}),
      }
    : null
  const ports = cache
    ? withCachedCompositions(
        withCachedBurnIns(
          withCachedFfmpeg(
            own,
            root,
            cache,
            (): Promise<string> => (version ??= ffmpegVersion(root))
          ),
          root,
          cache
        ),
        root,
        cache
      )
    : own
  return render(cutList.value, series.value, ports, rest)
}

/**
 * The folder every show's format is pinned in, one folder per format
 * (`templates.ts`), whose tests read their pins here.
 */
export const TEMPLATES_DIR = join(import.meta.dirname, "templates")

/** A path from where the command was typed (`pnpm --filter` sets INIT_CWD). */
export const here = (p: string): string =>
  resolvePath(process.env["INIT_CWD"] ?? process.cwd(), p)

export { fail, Refused } from "./refused"

/** Runs `main`, printing a refusal's reasons rather than a stack. */
export async function runCommand(main: () => Promise<void>): Promise<void> {
  try {
    await main()
  } catch (e) {
    if (!(e instanceof Refused)) throw e
    process.stderr.write(`${e.message}\n`)
    process.exitCode = 1
  }
}

export * from "./mailbox"
export * from "./speaking"

/** `value` as a routine writes a JSON file: two-space indent, one trailing newline. */
export const jsonText = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`

/** Each `.json` file in `dir`, by name in order, parsed; none when `dir` is missing. */
export async function jsonFilesIn(
  dir: string
): Promise<Array<{ name: string; body: unknown }>> {
  const names = await readdir(dir).catch((): Array<string> => {
    // Ignored: a folder `pull` never made holds no files, which is what this answers.
    return []
  })
  return Promise.all(
    names
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map(async (name) => ({ name, body: await readJson(join(dir, name)) }))
  )
}

/**
 * The Jobs mailbox a routine reads and puts to, from `JOBS_MAILBOX_URL` and
 * `JOBS_MAILBOX_TOKEN`; refused when either is unset. The token is never
 * printed.
 */
export function mailboxFromEnv(): Mailbox {
  const url = process.env["JOBS_MAILBOX_URL"]
  const token = process.env["JOBS_MAILBOX_TOKEN"]
  if (url === undefined || url === "" || token === undefined || token === "") {
    return fail(["JOBS_MAILBOX_URL and JOBS_MAILBOX_TOKEN must be set"])
  }
  return { url: url.replace(/\/+$/, ""), token, fetch }
}

/**
 * `url`'s JSON, or null where it can't be read; under CI an unread file
 * throws, never a skip that proved nothing.
 */
export async function readPinned(url: string): Promise<unknown> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${String(response.status)}`)
    const json: unknown = await response.json()
    return json
  } catch (error) {
    if (process.env["CI"]) throw error
    return null
  }
}
