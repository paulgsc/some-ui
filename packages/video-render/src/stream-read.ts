/**
 * Reading what the livestream's tools wrote (#3969): Tesseract's TSV of a
 * sampled frame, a local Whisper's JSON of a track (`whisper-ctranslate2
 * --word_timestamps True --output_format json`), and PySceneDetect's scene
 * list CSV. It is pure; `./stream-cli` runs the tools on the owner's
 * computer and hands their output here.
 */

import type { OcrLine, OcrWord } from "./stream-scan"

/**
 * The lines of a Tesseract TSV (`tesseract <png> stdout tsv`): its words
 * (level 5) with text, grouped by page, block, paragraph and line, in
 * reading order. A word read below `minConf` is kept: the scan fails
 * closed, so a doubtful word still counts.
 */
export function ocrLines(tsv: string): ReadonlyArray<OcrLine> {
  const table = tsv.split(/\r?\n/u).slice(1)
  const lines = new Map<string, Array<OcrWord>>()
  for (const row of table) {
    const c = row.split("\t")
    if (c.length < 12 || c[0] !== "5") continue
    const text = c.slice(11).join("\t").trim()
    if (text.length === 0) continue
    const key = c.slice(1, 5).join(".")
    const word: OcrWord = {
      text,
      box: {
        x: Number(c[6]),
        y: Number(c[7]),
        width: Number(c[8]),
        height: Number(c[9]),
      },
      conf: Number(c[10]),
    }
    const line = lines.get(key)
    if (line === undefined) lines.set(key, [word])
    else line.push(word)
  }
  return rows([...lines.values()]).map((words) => ({ words }))
}

/** How far apart, in heights of its text, two of OCR's lines on one row may be and still be one line. */
const ROW_GAP_HEIGHTS = 4

const top = (ws: ReadonlyArray<OcrWord>): number =>
  Math.min(...ws.map((w) => w.box.y))
const bottom = (ws: ReadonlyArray<OcrWord>): number =>
  Math.max(...ws.map((w) => w.box.y + w.box.height))
const left = (ws: ReadonlyArray<OcrWord>): number =>
  Math.min(...ws.map((w) => w.box.x))
const right = (ws: ReadonlyArray<OcrWord>): number =>
  Math.max(...ws.map((w) => w.box.x + w.box.width))

/** Whether two of OCR's lines are one line of text it split: on one row, close beside each other. */
function oneRow(a: ReadonlyArray<OcrWord>, b: ReadonlyArray<OcrWord>): boolean {
  const overlap = Math.min(bottom(a), bottom(b)) - Math.max(top(a), top(b))
  const height = Math.min(bottom(a) - top(a), bottom(b) - top(b))
  const gap = Math.max(left(a), left(b)) - Math.min(right(a), right(b))
  return (
    overlap >= height / 2 &&
    gap <= ROW_GAP_HEIGHTS * Math.max(bottom(a) - top(a), bottom(b) - top(b))
  )
}

/**
 * OCR's lines joined where it split one line of text into blocks (a sparse
 * read splits `password:   hunter2` at its spaces), each joined line's
 * words left to right, so a pattern reads across the split.
 */
function rows(
  lines: ReadonlyArray<ReadonlyArray<OcrWord>>
): ReadonlyArray<ReadonlyArray<OcrWord>> {
  const out: Array<Array<OcrWord>> = []
  for (const line of lines) {
    const merged = [...line]
    for (let i = out.length - 1; i >= 0; i--) {
      const other = out[i]
      if (other !== undefined && oneRow(other, merged)) {
        merged.push(...other)
        out.splice(i, 1)
      }
    }
    out.push(merged)
  }
  return out.map((ws) => [...ws].sort((a, b) => a.box.x - b.box.x))
}

/** A word heard, on the recording's clock, and the track it was heard on. */
export type StreamWord = {
  readonly text: string
  readonly startMs: number
  readonly endMs: number
  readonly track: number
}

type WhisperJson = {
  readonly segments?: ReadonlyArray<{
    readonly words?: ReadonlyArray<{
      readonly word?: unknown
      readonly start?: unknown
      readonly end?: unknown
    }>
  }>
}

const isWhisper = (raw: unknown): raw is WhisperJson =>
  typeof raw === "object" && raw !== null && "segments" in raw

/**
 * The words of one track's Whisper JSON, each shifted by `offsetMs` (where
 * the transcribed audio starts on the recording's clock); null when the
 * JSON isn't Whisper's.
 */
export function heardWords(
  raw: unknown,
  track: number,
  offsetMs: number
): ReadonlyArray<StreamWord> | null {
  if (!isWhisper(raw)) return null
  return (raw.segments ?? []).flatMap((s) =>
    (s.words ?? []).flatMap((w) =>
      typeof w.word === "string" &&
      typeof w.start === "number" &&
      typeof w.end === "number" &&
      w.word.trim().length > 0
        ? [
            {
              text: w.word.trim(),
              startMs: Math.round(w.start * 1000) + offsetMs,
              endMs: Math.round(w.end * 1000) + offsetMs,
              track,
            },
          ]
        : []
    )
  )
}

/** A scene of the recording, from one cut to the next, in ms. */
export type StreamScene = { readonly startMs: number; readonly endMs: number }

/**
 * The scenes of a PySceneDetect scene list (`list-scenes`): its rows'
 * "Start Time (seconds)" and "End Time (seconds)" columns, read by name
 * from the header row, since the tool writes a timecode row above it.
 */
export function sceneList(csv: string): ReadonlyArray<StreamScene> {
  const rows = csv.split(/\r?\n/u).map((r) => r.split(","))
  const header = rows.findIndex((r) => r.includes("Start Time (seconds)"))
  const head = rows[header]
  if (head === undefined) return []
  const start = head.indexOf("Start Time (seconds)")
  const end = head.indexOf("End Time (seconds)")
  return rows.slice(header + 1).flatMap((r) => {
    const s = Number(r[start])
    const e = Number(r[end])
    return Number.isFinite(s) && Number.isFinite(e) && e > s
      ? [{ startMs: Math.round(s * 1000), endMs: Math.round(e * 1000) }]
      : []
  })
}
