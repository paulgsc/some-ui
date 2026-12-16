/**
 * Reading what the livestream's tools wrote (#3969): Tesseract's TSV of a
 * sampled frame, a local Whisper's JSON of the recording's sound (`whisper-ctranslate2
 * --word_timestamps True --output_format json`), and PySceneDetect's scene
 * list CSV. It is pure; `./stream-cli` runs the tools on the owner's
 * computer and hands their output here.
 */

import type { HeardWord } from "./heard"
import { STREAM_POLICY } from "./stream-policy"
import { bottom, right, union } from "./stream-scan"
import type { Box, OcrLine, OcrWord } from "./stream-scan"

/** The header row Tesseract's TSV opens with. */
const TSV_HEADER =
  "level page_num block_num par_num line_num word_num left top width height conf text"

/**
 * The lines of a Tesseract TSV (`tesseract <png> stdout tsv`): its words
 * (level 5) with text, grouped by page, block, paragraph and line, in
 * reading order; null when it isn't a TSV. A doubtful word is kept: the
 * scan fails closed on it.
 */
export function ocrLines(tsv: string): ReadonlyArray<OcrLine> | null {
  const [head, ...table] = tsv.split(/\r?\n/u)
  // A Tesseract without its tsv config prints plain text, which would read
  // as a frame with nothing on it: no header, no read.
  if (head?.split("\t").join(" ") !== TSV_HEADER) return null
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

/** The box around a line's words. */
const around = (ws: ReadonlyArray<OcrWord>): Box =>
  union(ws.map((w) => w.box)) ?? { x: 0, y: 0, width: 0, height: 0 }

/** Whether two of OCR's lines are one line of text it split: on one row, close beside each other. */
function oneRow(a: ReadonlyArray<OcrWord>, b: ReadonlyArray<OcrWord>): boolean {
  const p = around(a)
  const q = around(b)
  const overlap = Math.min(bottom(p), bottom(q)) - Math.max(p.y, q.y)
  const gap = Math.max(p.x, q.x) - Math.min(right(p), right(q))
  return (
    overlap >= Math.min(p.height, q.height) / 2 &&
    gap <= STREAM_POLICY.rowGapHeights * Math.max(p.height, q.height)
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

/** A word heard, on the recording's clock. */
export type StreamWord = Pick<HeardWord, "text" | "startMs" | "endMs">

type WhisperJson = {
  readonly segments?: ReadonlyArray<{
    readonly text?: unknown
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
 * The words of a Whisper JSON, on its audio's clock; null when the JSON
 * isn't Whisper's, or a segment says something and gives no words for it,
 * since what it said would then go unread.
 */
export function heardWords(raw: unknown): ReadonlyArray<StreamWord> | null {
  if (!isWhisper(raw)) return null
  const out: Array<StreamWord> = []
  for (const s of raw.segments ?? []) {
    const words = (s.words ?? []).flatMap((w) =>
      typeof w.word === "string" &&
      typeof w.start === "number" &&
      typeof w.end === "number" &&
      w.word.trim().length > 0
        ? [
            {
              text: w.word.trim(),
              startMs: Math.round(w.start * 1000),
              endMs: Math.round(w.end * 1000),
            },
          ]
        : []
    )
    const said = typeof s.text === "string" && /[\p{L}\p{N}]/u.test(s.text)
    if (said && words.length === 0) return null
    out.push(...words)
  }
  return out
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

/**
 * The times, in ms on the recording's clock, where ffmpeg's scene filter saw
 * the picture change (`select='gt(scene,x)',showinfo` printing `pts_time:`
 * to stderr), its clock starting at `offsetMs`; at most `mostPerSecond` in
 * any one second, the first of them kept.
 */
export function changeTimes(
  stderr: string,
  offsetMs: number,
  mostPerSecond: number
): ReadonlyArray<number> {
  const perSecond = new Map<number, number>()
  const out: Array<number> = []
  for (const m of stderr.matchAll(/pts_time:\s*([\d.]+)/gu)) {
    const at = Math.round(Number(m[1]) * 1000) + offsetMs
    if (!Number.isFinite(at)) continue
    const second = Math.floor(at / 1000)
    const n = perSecond.get(second) ?? 0
    if (n >= mostPerSecond) continue
    perSecond.set(second, n + 1)
    out.push(at)
  }
  return out
}

/**
 * Lines without the "words" taller than `tallestWordShare` of a frame
 * `frameHeight` tall: picture regions OCR took for glyphs (a blurred phone,
 * a panel), never text a viewer reads.
 */
export function textOnly(
  lines: ReadonlyArray<OcrLine>,
  frameHeight: number
): ReadonlyArray<OcrLine> {
  const tallest = frameHeight * STREAM_POLICY.tallestWordShare
  return lines
    .map((l) => ({ words: l.words.filter((w) => w.box.height <= tallest) }))
    .filter((l) => l.words.length > 0)
}
