/**
 * What is said in a video, as lines of timed words: a scene's own for its
 * captions, and the whole video's for the subtitle file beside it, which has
 * every voice's words, drawn or not (C2965).
 */

import type { CutList, Shot, TimedWord } from "./cut-list"
import type { ShotTime } from "./timing"

/**
 * The words of a scene's take that are heard, those inside its trim, in ms
 * from the scene's start: where the take is placed in it.
 */
export function heardWords(
  shot: Pick<Shot, "take" | "voiceInMs">
): ReadonlyArray<TimedWord> {
  const take = shot.take
  if (!take?.words) return []
  const atMs = shot.voiceInMs
  // A word the trim cuts into keeps the part of it that is heard.
  return take.words
    .filter((w) => w.endMs > take.inMs && w.startMs < take.outMs)
    .map((w) => ({
      text: w.text,
      startMs: atMs + Math.max(w.startMs, take.inMs) - take.inMs,
      endMs: atMs + Math.min(w.endMs, take.outMs) - take.inMs,
      // The feelings a conversation's notes gave it, which tint its caption.
      ...(w.notes === undefined ? {} : { notes: w.notes }),
    }))
}

/** A word that ends a sentence ends the speaker's line. */
const SENTENCE_END = /[.?!]["')\]]*$/

/**
 * Words as the speaker's lines (`@some-ui/burn-ins`' captions params): a
 * line ends with a sentence, and a caption never spans two.
 */
export function spokenLines(
  words: ReadonlyArray<TimedWord>
): ReadonlyArray<{ readonly words: ReadonlyArray<TimedWord> }> {
  const lines: Array<{ words: Array<TimedWord> }> = []
  let line: Array<TimedWord> = []
  for (const word of words) {
    line.push(word)
    if (SENTENCE_END.test(word.text)) {
      lines.push({ words: line })
      line = []
    }
  }
  if (line.length > 0) lines.push({ words: line })
  return lines
}

/** Everything said in a video, a sentence a line, from where the renderer put each scene (`shot-times.json`). */
export function linesInVideo(
  cut: CutList,
  times: ReadonlyArray<ShotTime>
): ReadonlyArray<{ readonly words: ReadonlyArray<TimedWord> }> {
  const startOf = new Map(times.map((t) => [t.id, t.startMs]))
  return cut.shots.flatMap((shot) => {
    const at = startOf.get(shot.id)
    if (at === undefined) return []
    return spokenLines(
      heardWords(shot).map(({ text, startMs, endMs }) => ({
        text,
        startMs: at + startMs,
        endMs: at + endMs,
      }))
    )
  })
}
