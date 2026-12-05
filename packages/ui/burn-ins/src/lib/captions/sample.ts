/**
 * Sample lines for the preview: a 49ers third-and-long, as a short's
 * voiceover might say it. The timings are made up, not measured: each word
 * lasts longer the longer it is, with a short gap between words and a pause
 * between lines, which is close enough to speech to tune a look on. Real
 * word timings come from the transcriber (README, "Word timings").
 */

import type { Speaker, SpokenLine, TimedWord, WordNote } from "./timing"

const SAMPLE_LINES: ReadonlyArray<string> = [
  "Third and eleven, Niners backed up at their own eighteen.",
  "Purdy steps up, buys one more second, and finds Kittle over the middle.",
  "Kittle shakes the first tackle, carries the second, and moves the chains.",
  "Two plays later it's first and goal. That's the drive that won the week.",
]

const FIRST_WORD_MS = 400
const GAP_MS = 40
const LINE_PAUSE_MS = 700

/** A word's length in time: a base plus a little per letter. */
const wordMs = (text: string): number => 140 + 38 * text.length

function timeLines(lines: ReadonlyArray<string>): ReadonlyArray<SpokenLine> {
  let at = FIRST_WORD_MS
  return lines.map((line) => {
    const words = line.split(" ").map((text): TimedWord => {
      const word = { text, startMs: at, endMs: at + wordMs(text) }
      at = word.endMs + GAP_MS
      return word
    })
    at += LINE_PAUSE_MS
    return { words }
  })
}

export const SAMPLE: ReadonlyArray<SpokenLine> = timeLines(SAMPLE_LINES)

/**
 * A made-up exchange for the sideline look (PDIP2): the owner's hunch, a
 * word of it carrying a feeling, then the agent's reply, each line naming
 * its speaker. Synthetic, never the owner's own take.
 */
const EXCHANGE: ReadonlyArray<{
  readonly speaker: Speaker
  readonly line: string
  readonly feel?: { readonly word: string; readonly note: WordNote }
}> = [
  {
    speaker: { name: "Mochi", whose: "owner" },
    line: "My gut says they win when the play breaks down.",
    feel: { word: "gut", note: { emotion: "intuition", weight: 0.9 } },
  },
  {
    speaker: { name: "Tin Bird", whose: "agent" },
    line: "The numbers agree, but only on third down.",
  },
]

export const SIDELINE_SAMPLE: ReadonlyArray<SpokenLine> = timeLines(
  EXCHANGE.map((e) => e.line)
).map((line, i) => {
  const e = EXCHANGE[i]
  if (e === undefined) return line
  return {
    speaker: e.speaker,
    words: line.words.map((w) =>
      e.feel?.word === w.text ? { ...w, notes: [e.feel.note] } : w
    ),
  }
})
