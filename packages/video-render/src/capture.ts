/**
 * A captured log as a live log's lines (#2980, C2672): the text a real
 * command printed, read into the terminal burn-in's lines for its
 * `terminal-v3`, each at the time the capture gives it.
 *
 * A capture is plain text, a line per line printed. A line may start with
 * its time, `HH:MM:SS.mmm`, optionally after a `MM-DD ` date, as
 * `adb logcat` prints it and as a timestamping tee writes it
 * (`docs/conversation-essays.md`, "What is on screen"); a line without one
 * is shown with the line before it. Times run from the first line's, at
 * `speed` times real time, after the command the guide ran, and past
 * midnight; lines printed together show a beat apart (`stepMs`), so a burst
 * scrolls by rather than arriving whole. A blank line is left out, a tab
 * shows as spaces, and a `\r` (adb's old line ends) is dropped; each line
 * kept is named by its number in the capture (`numbers`). A line holding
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
export const CAPTURE_TIMING = {
  commandMs: 600,
  firstLineMs: 900,
  /** The least time between two lines shown. */
  stepMs: 60,
} as const

const DAY_MS = 24 * 60 * 60 * 1000
/** A time this far before the one above it is the next day's. */
const ROLLOVER_MS = 12 * 60 * 60 * 1000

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
  | {
      readonly ok: true
      readonly lines: ReadonlyArray<LogLine>
      /** Each line's number in the capture; null for the command. */
      readonly numbers: ReadonlyArray<number | null>
    }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> } {
  const all = text
    .replace(/\r/gu, "")
    .replace(/\n$/u, "")
    .split("\n")
    .map((l) => l.replace(/\t/gu, "    "))
  // The last line that says something: a file's final newline ends a line.
  let said = all.length
  while (said > 0 && (all[said - 1] ?? "").trim() === "") said -= 1
  const from = o.from ?? 1
  const to = o.to ?? Math.max(said, 1)
  const speed = o.speed ?? 1
  if (from > to && from <= all.length && to >= 1)
    return {
      ok: false,
      problems: [
        `lines ${String(from)} to ${String(to)} run backwards: \`from\` comes first`,
      ],
    }
  if (from < 1 || to > all.length || from > to) {
    // Named as the author wrote the range: a `to` left out isn't theirs.
    const asked =
      o.to === undefined
        ? `lines from ${String(from)} on`
        : o.from === undefined
          ? `lines up to ${String(to)}`
          : `lines ${String(from)} to ${String(to)}`
    return {
      ok: false,
      problems: [
        `${asked} aren't in a capture of ${String(all.length)} ${all.length === 1 ? "line" : "lines"}`,
      ],
    }
  }
  if (!(speed > 0))
    return { ok: false, problems: ["speed must be more than 0"] }
  const picked = all
    .slice(from - 1, to)
    .map((line, i) => ({ line, number: from + i }))
    .filter(({ line }) => line.trim() !== "")
  if (picked.length === 0)
    return {
      ok: false,
      problems: [
        `lines ${String(from)} to ${String(to)} are blank: there is nothing to show`,
      ],
    }
  const start =
    o.command === undefined
      ? CAPTURE_TIMING.commandMs
      : CAPTURE_TIMING.commandMs + CAPTURE_TIMING.firstLineMs
  const problems: Array<string> = []
  let first: number | null = null
  let before: number | null = null
  let day = 0
  let last = start - CAPTURE_TIMING.stepMs
  const lines = picked.map(({ line, number }): LogLine => {
    const read = captureTime(line)
    let real = last
    if (read !== null) {
      if (before !== null && read < before - ROLLOVER_MS) day += DAY_MS
      else if (before !== null && read < before)
        problems.push(
          `line ${String(number)} is timed before the line above it`
        )
      before = read
      first ??= read + day
      real = start + Math.round((read + day - first) / speed)
    }
    const atMs = Math.max(real, last + CAPTURE_TIMING.stepMs)
    last = atMs
    if (o.keep === undefined) return { text: line, atMs }
    return line.includes(o.keep)
      ? { keyword: line, atMs }
      : { comment: line, atMs }
  })
  if (problems.length > 0) return { ok: false, problems }
  const numbers = picked.map(({ number }) => number)
  return o.command === undefined
    ? { ok: true, lines, numbers }
    : {
        ok: true,
        lines: [
          { prompt: "$", keyword: o.command, atMs: CAPTURE_TIMING.commandMs },
          ...lines,
        ],
        numbers: [null, ...numbers],
      }
}
