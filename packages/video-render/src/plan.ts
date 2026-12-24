/**
 * The ffmpeg calls that draw a video, as data. Pure: given the resolved
 * scenes, where each sits (`timing.ts`) and what each source file is (its
 * size and length, read by the runtime), it returns argument lists, so a
 * test can check every vocabulary member without running ffmpeg, and the
 * runtime only runs what is written here.
 *
 * The steps: each scene to a segment (picture only, a whole number of
 * frames); the voice, its takes placed on one track, measured and brought
 * to -16 LUFS, as the build-journal skill's `render.py` did; the music bed,
 * lowered while each take plays; the sound, summing voice, bed and cues;
 * then one assembly that joins the segments with their transitions, lays
 * the burn-ins over them, and adds the sound. Every step but the sum and
 * the joins reads one input, and the test checks each step's bytes.
 *
 * Every output is written bit-exact (no encoder tags, no metadata, no
 * timestamps), so the same inputs and the same ffmpeg give the same bytes.
 */

import { assertNever } from "@some-ui/core-utils"

import type { Capture, Picture } from "./cut-list"
import type { ResolvedShot } from "./resolve"
import type { Series } from "./series"
import type { Placed } from "./timing"
import { toMs } from "./timing"
import type { Motion, MusicMode, Transition } from "./vocabulary"

/** What the runtime read about a source file. */
export type SourceFacts = {
  readonly width: number
  readonly height: number
  readonly durationMs: number
  /** How many sound streams it carries, where the probe counted them. */
  readonly audioTracks?: number
}

export type Facts = ReadonlyMap<string, SourceFacts>

export type FfmpegCall = { readonly args: ReadonlyArray<string> }

export const QUIET = ["-hide_banner", "-nostdin", "-v", "error", "-y"]
/** VR1. */
export const BITEXACT = [
  "-fflags",
  "+bitexact",
  "-flags:v",
  "+bitexact",
  "-flags:a",
  "+bitexact",
  "-map_metadata",
  "-1",
  "-map_chapters",
  "-1",
]

/**
 * VR1: what one ffmpeg call may hold. Each input is decoded on one thread
 * and the encoder runs on two, whatever the machine has, so the same video
 * gives the same bytes on any machine and a decoder holds a few frames, not
 * one per core. Measured on a week of the call (38 crossfaded 1080p scenes),
 * joining them in one call peaked at 4.17 GB with ffmpeg's own threads,
 * 2.10 GB pinned, and grew by about 46 MB a scene, so scenes are also joined
 * at most JOIN_BATCH at a time (`planJoin`): a call's memory is bounded by
 * the batch, never by the length of the video.
 */
const DECODE = ["-threads", "1"] as const
const ENCODE = ["-threads", "2"] as const
const FILTER_THREADS = ["-filter_complex_threads", "1"] as const

/**
 * SFEED10 (#2675): every video is BT.709, as YouTube reads HD. A segment is
 * drawn in RGB and turned to video once, by BT.709's matrix in the video
 * range (`TO_VIDEO`); a layer laid over the joined video is turned the same
 * way first; and every encode tags its stream so (`BT709`), so no player or
 * later step falls back to BT.601, ffmpeg's default for an untagged stream.
 * The frames carry the tags too (`setparams`): ffmpeg 7.1 on takes a stream's
 * primaries and transfer from its frames, not from `BT709`'s options, and
 * home's ffmpeg (6.1) and CI's (9.0) must both tag it.
 */
export const TO_VIDEO =
  "scale=out_color_matrix=bt709:out_range=tv," +
  "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv"
export const BT709 = [
  "-colorspace",
  "bt709",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
  "-color_range",
  "tv",
] as const

/** How many scene segments one ffmpeg call joins at most (VR1). */
export const JOIN_BATCH = 10

/** Seconds, exact to the microsecond, as ffmpeg reads them. */
const sec = (ms: number): string => (ms / 1000).toFixed(6)

/**
 * A frame's time, from the frame count rather than rounded ms: a transition
 * placed even a fraction of a frame off lets ffmpeg pick either neighbour,
 * which drops frames and changes from run to run.
 */
const at = (frames: number, fps: number): string => (frames / fps).toFixed(6)
const even = (n: number): number => Math.max(2, 2 * Math.round(n / 2))

/** Any audio, as the mixer takes it. */
const MONO = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono"

/** How long a punch-in takes to arrive, in ms. */
export const PUNCH_MS = 150

/** ffmpeg's `xfade` name for each transition; a cut is a join instead. */
const XFADE: Readonly<Record<Exclude<Transition, "cut">, string>> = {
  crossfade: "fade",
  "slow-crossfade": "fade",
  "dip-to-black": "fadeblack",
  "slide-up": "slideup",
  wipe: "wipeleft",
  zoom: "zoomin",
}

type Box = { readonly width: number; readonly height: number }

/**
 * Where a scene's picture sits: the window its series gives the scene's
 * layout (`windows`), else the series' window.
 */
export const windowOf = (
  shot: ResolvedShot,
  series: Series
): Series["window"] =>
  series.windows[shot.shot.layout ?? series.layout] ?? series.window

/**
 * The part of a still's file it shows: its `content`, which must lie inside
 * the file, else the whole file.
 */
function stillArea(
  shot: ResolvedShot,
  p: Extract<Picture, { kind: "still" }>,
  f: SourceFacts
): { readonly x: number; readonly y: number } & Box {
  const c = p.content
  if (c === undefined) return { x: 0, y: 0, width: f.width, height: f.height }
  if (c.x + c.width > f.width || c.y + c.height > f.height)
    throw new Error(
      `${shot.shot.id}: its content runs outside ${p.source} (${String(f.width)}x${String(f.height)})`
    )
  return c
}

/** The picture's size in its window: the window, or the source fitted in it. */
export function pictureBox(
  shot: ResolvedShot,
  series: Series,
  facts: Facts
): Box {
  const p = shot.shot.picture
  const win = windowOf(shot, series)
  if (p.kind === "composition") {
    throw new Error(`${shot.shot.id}: a composition is planned with its clip`)
  }
  if (p.kind === "screen") {
    throw new Error(`${shot.shot.id}: a screen is planned once it is resolved`)
  }
  if (p.kind === "card") return win
  if (p.kind === "capture" && p.framing.mode === "crop") return win
  const f = facts.get(p.source)
  if (!f) throw new Error(`${shot.shot.id}: no facts for ${p.source}`)
  const area = p.kind === "still" ? stillArea(shot, p, f) : f
  const k = Math.min(win.width / area.width, win.height / area.height)
  return { width: even(area.width * k), height: even(area.height * k) }
}

/**
 * The zoom factor over time, as an ffmpeg expression in `t` (seconds into
 * the scene), or null for a picture that does not zoom.
 */
export function zoomExpr(motion: Motion, durationMs: number): string | null {
  const d = Math.max(0.001, durationMs / 1000)
  switch (motion.kind) {
    case "still":
    case "pan":
    case "freeze": {
      return null
    }
    case "push-in": {
      return `(1+${motion.amount}*min(t/${d},1))`
    }
    case "pull-out": {
      return `(1+${motion.amount}*(1-min(t/${d},1)))`
    }
    case "punch-in": {
      // In at the first time, back out at the next, and so on: each step
      // eases over PUNCH_MS and then holds.
      const ramp = PUNCH_MS / 1000
      const steps = motion.at.map((ms, k) => {
        const sign = k % 2 === 0 ? "+" : "-"
        return `${sign}${motion.amount}*min(max((t-${ms / 1000})/${ramp},0),1)`
      })
      return `max(1,1${steps.join("")})`
    }
    default: {
      return assertNever(motion)
    }
  }
}

/**
 * The crop's top edge over time, in source pixels, as an expression in `t`:
 * eased between the pan's keys, held before the first and after the last.
 */
export function panExpr(
  keys: ReadonlyArray<readonly [number, number]>,
  toPx: (cssY: number) => number
): string {
  const ks = keys.map(([ms, y]) => [ms / 1000, toPx(y)] as const)
  const last = ks[ks.length - 1]
  const first = ks[0]
  if (!first || !last) return "0"
  const until: Array<readonly [number, string]> = [[first[0], String(first[1])]]
  for (const [i, b] of ks.entries()) {
    const a = ks[i - 1]
    if (!a) continue
    const span = Math.max(0.01, b[0] - a[0])
    until.push([
      b[0],
      a[1] === b[1]
        ? String(a[1])
        : `${a[1]}+(${b[1] - a[1]})*(1-cos(PI*(t-${a[0]})/${span}))/2`,
    ])
  }
  return stepAt(until, String(last[1]))
}

/**
 * The step `t` is in: each of `until`, in time order, holds before its time,
 * and `after` past the last. Halved, so it nests with their logarithm (BDK1, as `highestOf`).
 */
function stepAt(
  until: ReadonlyArray<readonly [number, string]>,
  after: string
): string {
  const half = Math.floor(until.length / 2)
  const split = until[Math.max(0, half - 1)]
  if (!split) return after
  const [at, value] = split
  if (half < 2)
    return `if(lt(t,${at}),${value},${stepAt(until.slice(1), after)})`
  return `if(lt(t,${at}),${stepAt(until.slice(0, half - 1), value)},${stepAt(until.slice(half), after)})`
}

/** The crop that frames a capture in the window, before any zoom. */
function captureCrop(
  p: Capture,
  motion: Motion,
  win: Box,
  f: SourceFacts
): string {
  if (p.framing.mode === "full") return ""
  const scale = f.width / p.cssWidth
  // The window's shape, as wide as the zoom allows and no taller than the
  // source; a source wider than the window is cropped at its sides.
  const wide = Math.min(f.width, even(f.width / p.framing.zoom))
  const ch = Math.min(f.height, even((win.height * wide) / win.width))
  const cw = Math.min(wide, even((win.width * ch) / win.height))
  const cx = Math.max(
    0,
    Math.min(f.width - cw, Math.round(p.framing.x * scale))
  )
  const toPx = (cssY: number): number =>
    Math.max(0, Math.min(f.height - ch, Math.round(cssY * scale)))
  const y =
    motion.kind === "pan"
      ? panExpr(motion.keys, toPx)
      : String(toPx(p.framing.y))
  return `crop=${cw}:${ch}:${cx}:'${y}',`
}

/**
 * The source's frames on the scene's clock: trimmed to its out (or its
 * freeze), at its speed, then its last frame held for as long as the scene
 * runs, so a take longer than the action freezes the picture, never repeats
 * it.
 */
function timeChain(shot: ResolvedShot, fps: number, frames: number): string {
  const p = shot.shot.picture
  if (p.kind !== "capture") return `fps=${fps}`
  const freezeAt =
    shot.motion.kind === "freeze" ? shot.motion.atMs * p.speed : null
  const outSpan = p.outMs === undefined ? null : p.outMs - p.inMs
  const span = [freezeAt, outSpan].filter((x) => x !== null)
  return [
    // trim reads a duration of 0 as none, so a freeze at 0 keeps one frame.
    !span.length
      ? ""
      : Math.min(...span) > 0
        ? `trim=duration=${sec(Math.min(...span))}`
        : "trim=end_frame=1",
    p.speed === 1 ? "setpts=PTS-STARTPTS" : `setpts=(PTS-STARTPTS)/${p.speed}`,
    `tpad=stop_mode=clone:stop_duration=${at(frames + fps, fps)}`,
    `fps=${fps}`,
  ]
    .filter(Boolean)
    .join(",")
}

/** The frames on the scene's clock, framed, moved and scaled to its box. */
function spaceChain(
  shot: ResolvedShot,
  series: Series,
  facts: Facts,
  box: Box,
  frames: number
): string {
  const p = shot.shot.picture
  const durationMs = toMs(frames, series.frame.fps)
  const parts: Array<string> = []
  if (p.kind === "capture") {
    const f = facts.get(p.source)
    if (!f) throw new Error(`${shot.shot.id}: no facts for ${p.source}`)
    parts.push(
      captureCrop(p, shot.motion, windowOf(shot, series), f).replace(/,$/, "")
    )
  } else if (p.kind === "still" && p.content !== undefined) {
    const f = facts.get(p.source)
    if (!f) throw new Error(`${shot.shot.id}: no facts for ${p.source}`)
    const c = stillArea(shot, p, f)
    parts.push(`crop=${c.width}:${c.height}:${c.x}:${c.y}`)
  }
  parts.push(`scale=${box.width}:${box.height}:flags=lanczos`)
  const z = zoomExpr(shot.motion, durationMs)
  if (z) {
    // The crop's offsets come from the same expression as the scale: crop
    // reads its input's size once, so a bare crop would zoom to a corner.
    const w = `2*trunc(${box.width}*${z}/2)`
    const h = `2*trunc(${box.height}*${z}/2)`
    parts.push(
      `scale=w='${w}':h='${h}':eval=frame:flags=lanczos`,
      `crop=${box.width}:${box.height}:x='(${w}-${box.width})/2':y='(${h}-${box.height})/2'`
    )
  }
  parts.push("setsar=1")
  return parts.filter(Boolean).join(",")
}

const cover = (b: Box): string =>
  `scale=${b.width}:${b.height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${b.width}:${b.height},setsar=1`

/** How many inputs `inputs` names: the index the next one gets. */
const inputCount = (inputs: ReadonlyArray<string>): number =>
  inputs.filter((a) => a === "-i").length

/**
 * `file`, a recording with transparency, as the next input, laid over `acc`
 * from `startFrame` on; where it ends first, the picture passes. Returns the
 * label of the result, `[label]`. Over a segment, still in RGB, it is laid
 * in RGB; over the joined video, it is turned to BT.709 first.
 */
function overlay(
  file: string,
  startFrame: number,
  fps: number,
  acc: string,
  label: string,
  inputs: Array<string>,
  filters: Array<string>,
  over: "rgb" | "video"
): string {
  const n = inputCount(inputs)
  inputs.push(...DECODE, "-i", file)
  const into = over === "rgb" ? "" : `${TO_VIDEO},format=yuva420p,`
  filters.push(
    `[${n}:v]${into}setpts=PTS-STARTPTS+${at(startFrame, fps)}/TB[${label}in]`,
    `${acc}[${label}in]overlay=0:0:eof_action=pass${over === "rgb" ? ":format=gbrp" : ""}[${label}]`
  )
  return `[${label}]`
}

/** A scene and where it sits. */
export type Scene = { readonly shot: ResolvedShot; readonly placed: Placed }

/**
 * One scene, picture only, to `out`: exactly `placed.frames` frames, with
 * `layer`, a recording with transparency from the scene's first frame (its
 * captions, SFEED11), laid over it where one is given.
 */
export function planSegment(
  { shot, placed }: Scene,
  series: Series,
  facts: Facts,
  out: string,
  layer?: string
): FfmpegCall {
  const { width, height, fps } = series.frame
  const frame = { width, height }
  const p = shot.shot.picture
  const inputs: Array<string> = []
  const filters: Array<string> = []
  const box = pictureBox(shot, series, facts)
  // The picture, when there is one, is input 0; the background follows it.
  let pic: string | null = null
  if (p.kind === "capture") {
    inputs.push(...DECODE, "-ss", sec(p.inMs), "-i", p.source)
    pic = "0:v"
  } else if (p.kind === "still") {
    inputs.push(
      ...DECODE,
      "-loop",
      "1",
      "-framerate",
      String(fps),
      "-i",
      p.source
    )
    pic = "0:v"
  }
  const bgIn = pic ? 1 : 0
  const bg = shot.background
  switch (bg.kind) {
    case "as-captured": {
      inputs.push(
        ...DECODE,
        "-f",
        "lavfi",
        "-i",
        `color=c=${series.ground}:s=${width}x${height}:r=${fps}`
      )
      filters.push(`[${bgIn}:v]setsar=1[bg]`)
      break
    }
    case "image": {
      inputs.push(
        ...DECODE,
        "-loop",
        "1",
        "-framerate",
        String(fps),
        "-i",
        bg.image.file
      )
      filters.push(`[${bgIn}:v]fps=${fps},${cover(frame)}[bg]`)
      break
    }
    case "blurred": {
      break
    }
    default: {
      assertNever(bg)
    }
  }
  if (pic) {
    const timed = timeChain(shot, fps, placed.frames)
    if (bg.kind === "blurred") {
      filters.push(
        `[${pic}]${timed},split=2[src][blur]`,
        `[blur]${cover(frame)},gblur=sigma=40[bg]`
      )
    } else {
      filters.push(`[${pic}]${timed}[src]`)
    }
    const win = windowOf(shot, series)
    const x = win.x + (win.width - box.width) / 2
    const y = win.y + (win.height - box.height) / 2
    filters.push(
      `[src]${spaceChain(shot, series, facts, box, placed.frames)}[pic]`,
      `[bg][pic]overlay=x=${x}:y=${y}:format=gbrp[framed]`
    )
  } else {
    // RGB, as a scene with a picture is, so `TO_VIDEO` turns both the same.
    filters.push(`[bg]format=gbrp[framed]`)
  }
  return segmentCall(
    inputs,
    filters,
    "[framed]",
    layer,
    placed.frames,
    fps,
    out
  )
}

/**
 * A composition scene (HYPER2), picture only, to `out`: `clip`, the
 * composition drawn over the whole frame for the scene's length
 * (`Ports.compositions`), with `layer` laid over it as over any scene.
 */
export function planCompositionSegment(
  { placed }: Scene,
  series: Series,
  clip: string,
  out: string,
  layer?: string
): FfmpegCall {
  const inputs = [...DECODE, "-i", clip]
  const filters = ["[0:v]setpts=PTS-STARTPTS,setsar=1[framed]"]
  return segmentCall(
    inputs,
    filters,
    "[framed]",
    layer,
    placed.frames,
    series.frame.fps,
    out
  )
}

/** A segment's call: `framed`, `layer` over it, as exactly `frames` frames. */
function segmentCall(
  inputs: Array<string>,
  filters: Array<string>,
  framed: string,
  layer: string | undefined,
  frames: number,
  fps: number,
  out: string
): FfmpegCall {
  const shown =
    layer === undefined
      ? framed
      : overlay(layer, 0, fps, framed, "layered", inputs, filters, "rgb")
  filters.push(`${shown}${TO_VIDEO},format=yuv420p[v]`)
  return {
    args: [
      ...QUIET,
      ...FILTER_THREADS,
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[v]",
      "-frames:v",
      String(frames),
      "-r",
      String(fps),
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "8",
      ...ENCODE,
      ...BT709,
      ...BITEXACT,
      out,
    ],
  }
}

/** A take placed in the video: its file, its trim, and where it starts. */
export type PlacedTake = {
  readonly file: string
  readonly inMs: number
  readonly outMs: number
  readonly atMs: number
}

export function placeTakes(
  scenes: ReadonlyArray<Scene>,
  fps: number
): ReadonlyArray<PlacedTake> {
  return scenes.flatMap(({ shot, placed }) => {
    const take = shot.shot.take
    if (!take) return []
    return [
      {
        file: take.file,
        inMs: take.inMs,
        outMs: take.outMs,
        atMs: toMs(placed.startFrame, fps) + shot.shot.voiceInMs,
      },
    ]
  })
}

/**
 * VR1 over ffmpeg's versions (#2785): the inputs of a mix are placed and
 * sized without depending on the order their ends arrive in. On ffmpeg 9
 * (CI's), in a graph of several inputs, an `adelay` sometimes loses what it
 * still holds when its input ends, so a cue or a take vanished from about
 * one render in six, and an `apad` after an `amix` sometimes added nothing.
 * So each input starts after exact silence joined in sequence (`concat`
 * runs its parts one after another), and is padded to the whole length on
 * its own, so every input of the mix ends on the same sample. A correct
 * render's bytes are unchanged; only the lost cases are gone.
 */
const toLength = (seconds: string): string =>
  `apad=whole_dur=${seconds},atrim=duration=${seconds}`

/**
 * Chain `head` (a graph fragment with no output label) heard from `atMs`
 * on, then `tail`, as `[out]`: exact silence, then it, in sequence.
 */
function placedAt(
  head: string,
  atMs: number,
  tail: string,
  out: string
): string {
  if (atMs <= 0) return `${head},${tail}[${out}]`
  return (
    `anullsrc=r=48000:cl=mono,atrim=duration=${sec(atMs)},${MONO}[${out}w];` +
    `${head}[${out}s];` +
    `[${out}w][${out}s]concat=n=2:v=0:a=1,${tail}[${out}]`
  )
}

/** Every take on one mono track, high-passed, the video's length. */
export function planVoice(
  takes: ReadonlyArray<PlacedTake>,
  totalMs: number,
  out: string
): FfmpegCall | null {
  if (!takes.length) return null
  const inputs = takes.flatMap((t) => ["-i", t.file])
  const chains = takes.map((t, i) => {
    const len = (t.outMs - t.inMs) / 1000
    return placedAt(
      `[${i}:a]atrim=start=${sec(t.inMs)}:end=${sec(t.outMs)},asetpts=PTS-STARTPTS,` +
        `${MONO},afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, len - 0.08).toFixed(6)}:d=0.08`,
      t.atMs,
      toLength(sec(totalMs)),
      `t${i}`
    )
  })
  const mix =
    `${takes
      .map((_, i) => `[t${i}]`)
      .join(
        ""
      )}amix=inputs=${takes.length}:normalize=0:duration=longest,highpass=f=70,` +
    `atrim=duration=${sec(totalMs)}[o]`
  return {
    args: [
      ...QUIET,
      ...inputs,
      "-filter_complex",
      [...chains, mix].join(";"),
      "-map",
      "[o]",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/** The true peak a levelled voice stays under, in dB. */
export const PEAK_DB = -1.5

/** loudnorm's target: `lufs` integrated, under `PEAK_DB` true peak. */
export const loudnessAt = (lufs: number): string =>
  `I=${String(lufs)}:TP=${String(PEAK_DB)}:LRA=11`

export const LOUDNESS = loudnessAt(-16)

/** The measuring pass: ffmpeg prints the voice's loudness as JSON. */
export function planMeasure(
  voice: string,
  target: string = LOUDNESS
): FfmpegCall {
  return {
    args: [
      "-hide_banner",
      "-nostdin",
      "-i",
      voice,
      "-af",
      `loudnorm=${target}:print_format=json`,
      "-f",
      "null",
      "-",
    ],
  }
}

export type Loudness = {
  readonly input_i: string
  readonly input_tp: string
  readonly input_lra: string
  readonly input_thresh: string
  readonly target_offset: string
}

/** The last JSON object ffmpeg printed, or null when it printed none. */
export function readLoudness(stderr: string): Loudness | null {
  const start = stderr.lastIndexOf("{")
  const end = stderr.lastIndexOf("}")
  if (start < 0 || end < start) return null
  try {
    const j: unknown = JSON.parse(stderr.slice(start, end + 1))
    if (typeof j !== "object" || j === null) return null
    const get = (k: string): string | null => {
      const v: unknown = Reflect.get(j, k)
      return typeof v === "string" ? v : null
    }
    const input_i = get("input_i")
    const input_tp = get("input_tp")
    const input_lra = get("input_lra")
    const input_thresh = get("input_thresh")
    const target_offset = get("target_offset")
    if (!input_i || !input_tp || !input_lra || !input_thresh || !target_offset)
      return null
    return { input_i, input_tp, input_lra, input_thresh, target_offset }
  } catch {
    return null
  }
}

/** A burn-in, recorded with transparency, and the frame it starts on. */
export type Layer = { readonly file: string; readonly startFrame: number }

/** A sound cue placed in the video. */
export type PlacedCue = { readonly file: string; readonly atMs: number }

/** What the sound step sums: each part already made, the video's length. */
export type Mix = {
  readonly totalFrames: number
  /** The levelled voice track, if any scene has a take. */
  readonly voice: string | null
  /** The music bed, already lowered under the voice. */
  readonly bed: string | null
  readonly cues: ReadonlyArray<PlacedCue>
}

/** What the last step joins: the segments, the burn-ins, the mixed sound. */
export type Assembly = {
  readonly scenes: ReadonlyArray<Scene>
  readonly segments: ReadonlyArray<string>
  readonly totalFrames: number
  readonly layers: ReadonlyArray<Layer>
  readonly mix: string
}

/** Where each scene's cues land, and which kit file sounds them. */
export function placeCues(
  scenes: ReadonlyArray<Scene>,
  series: Series
): ReadonlyArray<PlacedCue> {
  const fps = series.frame.fps
  return scenes.flatMap(({ shot, placed }) =>
    shot.cues.flatMap((c) => {
      const kit = series.sounds[c.sound]
      return kit
        ? [{ file: kit.file, atMs: toMs(placed.startFrame, fps) + c.atMs }]
        : []
    })
  )
}

/**
 * The bed's level and how far it drops while a take plays, per mode, in dB.
 * The cut list says when each take plays, so the bed follows that, not a
 * detector listening for the voice.
 */
const BED: Readonly<
  Record<Exclude<MusicMode, "off">, { lift: number; under: number }>
> = {
  "under-voice": { lift: 0, under: -10 },
  "up-between-lines": { lift: 6, under: -16 },
}

/** How long the bed takes to drop before a take, and to rise after it. */
const DUCK_IN_MS = 200
const DUCK_OUT_MS = 400

/**
 * The bed's gain over time, as an expression in `t`: 1 between takes,
 * `under` (as a fraction) while one plays, ramping between.
 */
export function duckExpr(
  takes: ReadonlyArray<PlacedTake>,
  underDb: number
): string {
  const under = 10 ** (underDb / 20)
  const din = DUCK_IN_MS / 1000
  const dout = DUCK_OUT_MS / 1000
  const windows = takes.map((k) => {
    const a = k.atMs / 1000
    const b = (k.atMs + k.outMs - k.inMs) / 1000
    return `min(clip((t-${(a - din).toFixed(3)})/${din},0,1),clip((${(b + dout).toFixed(3)}-t)/${dout},0,1))`
  })
  if (!windows.length) return "1"
  return `1-${(1 - under).toFixed(6)}*${highestOf(windows)}`
}

/**
 * The highest of `terms`, each `max` taking two, halved rather than chained.
 * ffmpeg refuses an expression nested about a hundred deep, and a chain is as
 * deep as the lines it covers.
 *
 * Promise BDK1 (`__tests__/plan.test.ts`): however many lines a video says or
 * keys a pan has, the bed drops for each line and the crop eases to each key,
 * in an expression that nests with their logarithm, never their number.
 */
function highestOf(terms: ReadonlyArray<string>): string {
  if (terms.length < 2) return terms.join("")
  const half = Math.ceil(terms.length / 2)
  return `max(${highestOf(terms.slice(0, half))},${highestOf(terms.slice(half))})`
}

/** The voice brought to -16 LUFS (or `target`), from the measured pass, on its own. */
export function planLevel(
  voice: string,
  loudness: Loudness,
  out: string,
  target: string = LOUDNESS
): FfmpegCall {
  const l = loudness
  return {
    args: [
      ...QUIET,
      "-i",
      voice,
      "-af",
      `loudnorm=${target}:measured_I=${l.input_i}:measured_TP=${l.input_tp}:` +
        `measured_LRA=${l.input_lra}:measured_thresh=${l.input_thresh}:` +
        `offset=${l.target_offset}:linear=true,${MONO}`,
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * `voice`'s peaks brought under `peakDb`, the rest of it as it was, its
 * length kept: limited at 192 kHz, so a peak between two samples is caught.
 */
export function planPeaks(
  voice: string,
  peakDb: number,
  out: string
): FfmpegCall {
  // alimiter takes a limit of 0.0625 (-24 dB) to 1.
  const limit = Math.min(1, Math.max(0.0625, 10 ** (peakDb / 20)))
  return {
    args: [
      ...QUIET,
      "-i",
      voice,
      "-af",
      `aresample=192000,alimiter=level=false:latency=true:limit=${limit.toFixed(6)}:attack=5:release=50,${MONO}`,
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/** A path as one value inside a filtergraph: escaped for the option, then for the graph. */
const filterValue = (path: string): string =>
  path
    .replace(/[\\':]/g, (c) => `\\${c}`)
    .replace(/[\\'[\],;]/g, (c) => `\\${c}`)

/**
 * The first step of conditioning one of the owner's takes (HISS1, C1611):
 * the take as mono at 48 kHz, high-passed at 80 Hz and denoised by RNNoise
 * (`arnndn`) with the pinned `model`, written as 16-bit PCM for the
 * screener to read. One input, so the same take gives the same bytes.
 */
export function planRnnoise(
  take: string,
  model: string,
  out: string
): FfmpegCall {
  return {
    args: [
      ...QUIET,
      "-i",
      take,
      "-af",
      `${MONO},highpass=f=80,arnndn=m=${filterValue(model)},${MONO}`,
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * One of the owner's takes conditioned, before its level (HOST12): high-
 * passed, denoised from its own floor (`floorDb`), cut to `kept` with a fade
 * at each join, and sped up by `tempo` with its pitch kept. One input, so
 * the same take and cut give the same bytes.
 */
export function planCondition(
  take: string,
  cut: {
    readonly kept: ReadonlyArray<{
      readonly fromMs: number
      readonly toMs: number
    }>
    readonly floorDb: number
    readonly tempo: number
    readonly fadeMs: number
  },
  out: string
): FfmpegCall {
  if (cut.kept.length === 0)
    throw new Error("a take keeps at least one stretch")
  const nf = Math.min(-20, Math.max(-80, Math.round(cut.floorDb)))
  const fade = sec(cut.fadeMs)
  const n = cut.kept.length
  const parts = cut.kept.map((s, i) => {
    const fadesOut = sec(Math.max(0, s.toMs - s.fromMs - cut.fadeMs))
    return (
      `[c${String(i)}]atrim=start=${sec(s.fromMs)}:end=${sec(s.toMs)},asetpts=PTS-STARTPTS,` +
      `afade=t=in:d=${fade},afade=t=out:st=${fadesOut}:d=${fade}[k${String(i)}];`
    )
  })
  const graph = `[0:a]${MONO},highpass=f=80,afftdn=nf=${String(nf)},asplit=${String(n)}${cut.kept
    .map((_, i) => `[c${String(i)}]`)
    .join("")};${parts.join("")}${cut.kept
    .map((_, i) => `[k${String(i)}]`)
    .join(
      ""
    )}concat=n=${String(n)}:v=0:a=1,atempo=${cut.tempo.toFixed(6)},${MONO}[a]`
  return {
    args: [
      ...QUIET,
      "-i",
      take,
      "-filter_complex",
      graph,
      "-map",
      "[a]",
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * The music bed alone: looped to the video's length, at its level, lowered
 * while each take plays. One input, in fixed 10 ms blocks, so the gain
 * steps fall at the same samples every time.
 */
export function planBed(
  music: Exclude<MusicMode, "off">,
  takes: ReadonlyArray<PlacedTake>,
  totalFrames: number,
  series: Series,
  out: string
): FfmpegCall | null {
  if (!series.music) return null
  const bed = BED[music]
  const total = at(totalFrames, series.frame.fps)
  return {
    args: [
      ...QUIET,
      "-stream_loop",
      "-1",
      "-i",
      series.music.bed.file,
      "-af",
      `${MONO},atrim=duration=${total},asetnsamples=n=480:p=1,` +
        `volume=${series.music.gainDb + bed.lift}dB,` +
        `volume='${duckExpr(takes, bed.under)}':eval=frame`,
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * The sound: the voice, the bed and the cues summed, the video's length,
 * to a WAV. Every part is made first on its own; this only adds them.
 */
export function planMix(a: Mix, series: Series, out: string): FfmpegCall {
  const total = at(a.totalFrames, series.frame.fps)
  const inputs: Array<string> = []
  const filters: Array<string> = []
  const parts: Array<string> = []
  let next = 0
  for (const file of [a.voice, a.bed]) {
    if (!file) continue
    inputs.push("-i", file)
    filters.push(`[${next}:a]${MONO},${toLength(total)}[p${next}]`)
    parts.push(`[p${next++}]`)
  }
  a.cues.forEach((c, i) => {
    inputs.push("-i", c.file)
    filters.push(
      placedAt(
        `[${next++}:a]${MONO}`,
        c.atMs,
        `volume=${series.soundGainDb}dB,${toLength(total)}`,
        `c${i}`
      )
    )
    parts.push(`[c${i}]`)
  })
  const tail = `apad=whole_dur=${total},atrim=duration=${total},aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo[a]`
  if (parts.length) {
    filters.push(
      `${parts.join("")}amix=inputs=${parts.length}:normalize=0:duration=longest,${tail}`
    )
  } else {
    inputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono")
    filters.push(`[${next}:a]${tail}`)
  }
  return {
    args: [
      ...QUIET,
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[a]",
      "-c:a",
      "pcm_s16le",
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * Each segment's input, then the chain that joins them, as the timeline from
 * `originFrame` on: each scene's transition at its own frame, less the
 * origin. Returns the label of the joined picture.
 */
function joinChain(
  scenes: ReadonlyArray<Scene>,
  segments: ReadonlyArray<string>,
  originFrame: number,
  fps: number,
  inputs: Array<string>,
  filters: Array<string>
): string {
  const first = inputCount(inputs)
  segments.forEach((file, i) => {
    inputs.push(...DECODE, "-i", file)
    filters.push(`[${first + i}:v]settb=AVTB,setpts=PTS-STARTPTS[s${i}]`)
  })
  let acc = "[s0]"
  scenes.forEach(({ shot: s, placed: p }, i) => {
    if (i === 0) return
    const label = `[j${i}]`
    if (s.transitionIn === "cut") {
      filters.push(`${acc}[s${i}]concat=n=2:v=1:a=0${label}`)
    } else {
      filters.push(
        `${acc}[s${i}]xfade=transition=${XFADE[s.transitionIn]}:` +
          `duration=${at(p.overlapFrames, fps)}:offset=${at(p.startFrame - originFrame, fps)}${label}`
      )
    }
    acc = label
  })
  return acc
}

/**
 * VR1: joins at most JOIN_BATCH segments, picture only, to `out`, a part as
 * near-lossless as a segment. Its first scene starts it, so a part is placed
 * where its first scene is and joins the part before it by that scene's
 * transition, as the scenes themselves would have.
 */
export function planJoin(
  scenes: ReadonlyArray<Scene>,
  segments: ReadonlyArray<string>,
  series: Series,
  out: string
): FfmpegCall {
  const fps = series.frame.fps
  const first = scenes[0]
  const last = scenes.at(-1)
  if (!first || !last) throw new Error("a part joins at least one scene")
  const originFrame = first.placed.startFrame
  const inputs: Array<string> = []
  const filters: Array<string> = []
  const acc = joinChain(scenes, segments, originFrame, fps, inputs, filters)
  filters.push(`${acc}format=yuv420p[v]`)
  return {
    args: [
      ...QUIET,
      ...FILTER_THREADS,
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[v]",
      "-frames:v",
      String(last.placed.startFrame + last.placed.frames - originFrame),
      "-r",
      String(fps),
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "8",
      ...ENCODE,
      ...BT709,
      ...BITEXACT,
      out,
    ],
  }
}

/**
 * The scenes `planAssembly` joins when they were joined JOIN_BATCH at a
 * time: each part stands where its first scene does, for as long as its
 * scenes run, and comes in by that scene's transition.
 */
export function batches<T>(
  items: ReadonlyArray<T>
): ReadonlyArray<ReadonlyArray<T>> {
  const out: Array<ReadonlyArray<T>> = []
  for (let i = 0; i < items.length; i += JOIN_BATCH)
    out.push(items.slice(i, i + JOIN_BATCH))
  return out
}

export function partScene(scenes: ReadonlyArray<Scene>, index: number): Scene {
  const first = scenes[0]
  const last = scenes.at(-1)
  if (!first || !last) throw new Error("a part joins at least one scene")
  return {
    shot: first.shot,
    placed: {
      ...first.placed,
      id: `part-${index}`,
      frames:
        last.placed.startFrame + last.placed.frames - first.placed.startFrame,
    },
  }
}

/** Joins the segments, lays the burn-ins on, adds the mixed sound, to `out`. */
export function planAssembly(
  a: Assembly,
  series: Series,
  out: string
): FfmpegCall {
  const fps = series.frame.fps
  const inputs: Array<string> = []
  const filters: Array<string> = []
  let acc = joinChain(a.scenes, a.segments, 0, fps, inputs, filters)
  a.layers.forEach((layer, i) => {
    acc = overlay(
      layer.file,
      layer.startFrame,
      fps,
      acc,
      `l${i}`,
      inputs,
      filters,
      "video"
    )
  })
  filters.push(`${acc}format=yuv420p[v]`)
  const mix = inputCount(inputs)
  inputs.push(...DECODE, "-i", a.mix)
  return {
    args: [
      ...QUIET,
      ...FILTER_THREADS,
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[v]",
      "-map",
      `${mix}:a`,
      "-frames:v",
      String(a.totalFrames),
      "-r",
      String(fps),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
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
      ...ENCODE,
      ...BT709,
      ...BITEXACT,
      out,
    ],
  }
}
