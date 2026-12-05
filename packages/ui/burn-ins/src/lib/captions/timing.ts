/**
 * From timed words to captions: each spoken line's words, grouped into the
 * captions shown one after another.
 *
 * A caption starts at its first word and, within its line, takes the next
 * word unless that word comes after a pause longer than `pauseMs`, would make
 * the caption last longer than `maxCaptionMs`, or would no longer fit in two
 * lines. A caption never spans two spoken lines. It stays up `lingerMs` past
 * its last word, and never past the next caption's start.
 *
 * Words are taken in the order given; each line's words are expected in time
 * order, and lines in time order.
 */

import { breakLines, type Measure } from "@burn-ins/lib/lines"
import type { Whose } from "@burn-ins/lib/whose"
import type { Emotion } from "@some-ui/styles/brand/host"

import { measureFor, type CaptionGeometry } from "./layout"
import type { CaptionTheme } from "./theme"

/** A feeling a word carries, and how much, in the host's terms (HOST7). */
export type WordNote = { readonly emotion: Emotion; readonly weight: number }

export type TimedWord = {
  readonly text: string
  readonly startMs: number
  readonly endMs: number
  /** What the speaker feels as they say it, when the cut list says (PDIP2). */
  readonly notes?: ReadonlyArray<WordNote>
}

/** Who says a line: the name its chip shows, and whose part it is (`../whose`). */
export type Speaker = { readonly name: string; readonly whose: Whose }

/** One of the speaker's lines: a sentence or phrase said in one go. */
export type SpokenLine = {
  readonly words: ReadonlyArray<TimedWord>
  readonly speaker?: Speaker
}

export type Caption = {
  readonly startMs: number
  readonly endMs: number
  /** One or two lines of words, as they are drawn. */
  readonly rows: ReadonlyArray<ReadonlyArray<TimedWord>>
  /** Who says it: its line's speaker, when the line names one. */
  readonly speaker?: Speaker
}

export type GroupingRules = {
  readonly pauseMs: number
  readonly maxCaptionMs: number
  readonly lingerMs: number
}

const GROUPING: GroupingRules = {
  pauseMs: 450,
  maxCaptionMs: 3200,
  lingerMs: 500,
}

export const MAX_ROWS = 2

export function groupCaptions(
  lines: ReadonlyArray<SpokenLine>,
  measure: Measure,
  rules: GroupingRules = GROUPING
): ReadonlyArray<Caption> {
  const groups: Array<ReadonlyArray<TimedWord>> = []
  /** Each group's speaker, by its index; a caption never spans two lines. */
  const speakers: Array<Speaker | undefined> = []
  for (const line of lines) {
    let group: Array<TimedWord> = []
    for (const word of line.words) {
      const first = group[0]
      const last = group.at(-1)
      if (
        first !== undefined &&
        last !== undefined &&
        (word.startMs - last.endMs > rules.pauseMs ||
          word.endMs - first.startMs > rules.maxCaptionMs ||
          breakLines([...group, word], measure).length > MAX_ROWS)
      ) {
        groups.push(group)
        speakers.push(line.speaker)
        group = []
      }
      group.push(word)
    }
    if (group.length > 0) {
      groups.push(group)
      speakers.push(line.speaker)
    }
  }
  return groups.flatMap((words, i) => {
    const first = words[0]
    const last = words.at(-1)
    if (first === undefined || last === undefined) return []
    const next = groups[i + 1]?.[0]
    const linger = last.endMs + rules.lingerMs
    const speaker = speakers[i]
    return [
      {
        startMs: first.startMs,
        endMs: next === undefined ? linger : Math.min(linger, next.startMs),
        rows: breakLines(words, measure),
        ...(speaker === undefined ? {} : { speaker }),
      },
    ]
  })
}

/** The captions for spoken lines, as drawn in a theme sized for a frame. */
export const captionsFor = (
  lines: ReadonlyArray<SpokenLine>,
  theme: CaptionTheme,
  geometry: CaptionGeometry
): ReadonlyArray<Caption> => groupCaptions(lines, measureFor(theme, geometry))

/** When the last caption leaves the screen; 0 for none. */
export const runtimeOf = (captions: ReadonlyArray<Caption>): number =>
  captions.at(-1)?.endMs ?? 0
