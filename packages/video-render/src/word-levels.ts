/**
 * How loud each word of a take is said (#3659): the speech fact a cover's
 * pose follows (`@some-ui/styles/brand/host-exposure`), set on a spoken
 * word as `level` beside its `stress`. A pure function of the take's
 * samples: the word's own level over its times, placed between the take's
 * speaking level (`speakingDb`, 1) and `rangeDb` under it (0), so a word
 * that trails off reads lower than the words before it, whatever the
 * take's gain.
 */

import type { TimedWord } from "./cut-list"
import { framesOf, SILENT_DB, speakingDb, TAKE_POLICY } from "./owner-takes"

/** How a word's level is read (C1674): the preview's floor, 42 dB under the voice. */
const LEVEL_POLICY = {
  rangeDb: 42,
} as const

/** Each of `words`' level in the take `samples` at `rate`, 0 to 1, in order. */
export function wordLevels(
  samples: Float32Array,
  rate: number,
  words: ReadonlyArray<Pick<TimedWord, "startMs" | "endMs">>
): ReadonlyArray<number> {
  const f = TAKE_POLICY.frameMs
  const frames = framesOf(samples, rate, f)
  const speaking = speakingDb(frames)
  return words.map((w) => {
    const own = frames.slice(
      Math.floor(w.startMs / f),
      Math.max(Math.floor(w.startMs / f) + 1, Math.ceil(w.endMs / f))
    )
    const energy =
      own.reduce(
        (sum, fr) => sum + (fr.db > SILENT_DB ? 10 ** (fr.db / 10) : 0),
        0
      ) / Math.max(1, own.length)
    const db = energy > 0 ? 10 * Math.log10(energy) : -Infinity
    return Math.min(1, Math.max(0, 1 + (db - speaking) / LEVEL_POLICY.rangeDb))
  })
}
