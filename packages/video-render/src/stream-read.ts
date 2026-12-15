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
  const rows = tsv.split(/\r?\n/u).slice(1)
  const lines = new Map<string, Array<OcrWord>>()
  for (const row of rows) {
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
  return [...lines.values()].map((words) => ({ words }))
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
