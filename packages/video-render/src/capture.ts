/**
 * A captured log as a live log's lines (#2980, C2672): the text a real
 * command printed, read into the terminal burn-in's lines for its
 * `terminal-v3`, each at the time the capture gives it.
 *
 * A capture is plain text, a line per line printed. A line may start with
 * its time, `HH:MM:SS.mmm`, optionally after a `MM-DD ` date, as
 * `adb logcat` prints it and as a timestamping tee writes it
 * (`docs/conversation-essays.md`, "The look"); a line without one is shown
 * at the time of the line before it. Times run from the first line's, at
 * `speed` times real time, after the command the guide ran. A line holding
 * `keep` (the tag of the lines a guide points at, such as `SomeUI`) is drawn
 * in the key colour, the rest muted. Nothing is cut or reworded: a line the
 * card can't draw (a value, a character its type lacks) is refused by the
 * burn-in, naming it.
 */

/** A live log's line, in the terminal burn-in's params. */
export type LogLine =
  | { readonly prompt: "$"; readonly keyword: string; readonly atMs: number }
  | { readonly keyword: string; readonly atMs: number }
  | { readonly comment: string; readonly atMs: number }
  | { readonly text: string; readonly atMs: number }

export type CaptureOptions = {
  /** The command that printed it, shown first behind a prompt. */
  readonly command?: string
  /** The tag of the lines the guide points at. */
  readonly keep?: string
  /** The capture's lines to show, counted from 1, both ends kept. */
  readonly from?: number
  readonly to?: number
  /** How many times faster than it was captured the log plays. */
  readonly speed?: number
}

/** When the command shows, and how long after it the first line prints. */
export const CAPTURE_TIMING = { commandMs: 600, firstLineMs: 900 } as const

const TIME = /^(?:\d\d-\d\d\s+)?(\d\d):(\d\d):(\d\d)\.(\d{3})\b/u

/** The ms of the day `line` starts with, or null when it starts with none. */
export function captureTime(line: string): number | null {
  const m = TIME.exec(line)
  if (m === null) return null
  const [h, min, sec, ms] = m.slice(1).map(Number)
  return (((h ?? 0) * 60 + (min ?? 0)) * 60 + (sec ?? 0)) * 1000 + (ms ?? 0)
}

/**
 * The lines of `text` a live log shows, timed, or the reasons it can't:
 * a range outside the capture, no line in it, or a time that runs back.
 */
export function captureLines(
  text: string,
  o: CaptureOptions = {}
):
  | { readonly ok: true; readonly lines: ReadonlyArray<LogLine> }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> } {
  const all = text.replace(/\r\n/gu, "\n").replace(/\n$/u, "").split("\n")
  const from = o.from ?? 1
  const to = o.to ?? all.length
  const speed = o.speed ?? 1
  if (from < 1 || to > all.length || from > to)
    return {
      ok: false,
      problems: [
        `lines ${String(from)} to ${String(to)} aren't in a capture of ${String(all.length)} lines`,
      ],
    }
  if (!(speed > 0)) return { ok: false, problems: ["speed is more than 0"] }
  const picked = all.slice(from - 1, to)
  const start =
    o.command === undefined
      ? CAPTURE_TIMING.commandMs
      : CAPTURE_TIMING.commandMs + CAPTURE_TIMING.firstLineMs
  const problems: Array<string> = []
  let first: number | null = null
  let last = start
  const lines = picked.map((line, i): LogLine => {
    const at = captureTime(line)
    if (at !== null) {
      first ??= at
      const ms = start + Math.round((at - first) / speed)
      if (ms < last)
        problems.push(
          `line ${String(from + i)} is timed before the line above it`
        )
      last = Math.max(last, ms)
    }
    const atMs = last
    if (o.keep === undefined) return { text: line, atMs }
    return line.includes(o.keep)
      ? { keyword: line, atMs }
      : { comment: line, atMs }
  })
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    lines:
      o.command === undefined
        ? lines
        : [
            { prompt: "$", keyword: o.command, atMs: CAPTURE_TIMING.commandMs },
            ...lines,
          ],
  }
}
