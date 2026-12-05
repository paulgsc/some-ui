/**
 * How loud each word of a turn is said (#3659): the speech fact a cover's
 * pose follows (`@some-ui/styles/brand/host-exposure`), set on a spoken
 * word as `level` beside its `stress`. A pure function of the take's
 * samples, as the preview the owner approved (B v2) reads it: each word's
 * own level, placed against the turn's own loud end, the 95th percentile of its
 * level over v2's 300 ms windows (1), down `rangeDb` under it (0). So a line that tapers by
 * a few decibels reads as falling, whatever the take's gain.
 */

import type { TimedWord } from "./cut-list"
import { framesOf, SILENT_DB, TAKE_POLICY } from "./owner-takes"

/** How a word's level is read (C1674): v2's 12 dB under the turn's loud end, and that end's percentile. */
const LEVEL_POLICY = {
  rangeDb: 12,
  loudPercentile: 0.95,
  windowMs: 300,
} as const

/** Each of one turn's `words`' level in the take `samples` at `rate`, 0 to 1, in order. */
export function wordLevels(
  samples: Float32Array,
  rate: number,
  words: ReadonlyArray<Pick<TimedWord, "startMs" | "endMs">>
): ReadonlyArray<number> {
  const f = TAKE_POLICY.frameMs
  const frames = framesOf(samples, rate, f)
  const dbs = words.map((w) => {
    const from = Math.floor(w.startMs / f)
    const own = frames.slice(from, Math.max(from + 1, Math.ceil(w.endMs / f)))
    const energy =
      own.reduce(
        (sum, fr) => sum + (fr.db > SILENT_DB ? 10 ** (fr.db / 10) : 0),
        0
      ) / Math.max(1, own.length)
    return energy > 0 ? 10 * Math.log10(energy) : -Infinity
  })
  // The turn's loud end, over a window as long as v2's (±150 ms) at each
  // frame of its words, counting only the words' own frames: on the same
  // footing as a word's own mean, so no silence between short words lowers
  // it and no single short loud word sets it alone.
  const inWord = frames.map((_, i) =>
    words.some(
      (w) => i >= Math.floor(w.startMs / f) && i < Math.ceil(w.endMs / f)
    )
  )
  const sums = [0]
  const counts = [0]
  frames.forEach((fr, i) => {
    const on = inWord[i] === true && fr.db > SILENT_DB
    sums.push((sums.at(-1) ?? 0) + (on ? 10 ** (fr.db / 10) : 0))
    counts.push((counts.at(-1) ?? 0) + (inWord[i] === true ? 1 : 0))
  })
  const half = Math.round(LEVEL_POLICY.windowMs / 2 / f)
  const windowDb = (i: number): number => {
    const from = Math.max(0, i - half)
    const to = Math.min(frames.length, i + half)
    const n = (counts[to] ?? 0) - (counts[from] ?? 0)
    const mean = n > 0 ? ((sums[to] ?? 0) - (sums[from] ?? 0)) / n : 0
    return mean > 0 ? 10 * Math.log10(mean) : -Infinity
  }
  const heard = frames
    .flatMap((_, i) => (inWord[i] === true ? [windowDb(i)] : []))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const loud =
    heard[
      Math.min(
        heard.length - 1,
        Math.floor(LEVEL_POLICY.loudPercentile * heard.length)
      )
    ]
  if (loud === undefined) return dbs.map(() => 0)
  return dbs.map((db) =>
    Math.min(1, Math.max(0, 1 + (db - loud) / LEVEL_POLICY.rangeDb))
  )
}
