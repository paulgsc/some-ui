/**
 * The livestream's known lines (#3969): what was said on the stream that a
 * record already holds word for word. The agent's replies were played by
 * text-to-speech from the coordinating session's transcript, and the
 * owner's typed prompts are mostly dictation of what they said aloud. Each
 * line carries when it was written, and the stream's start anchors it.
 *
 * Placing them comes before any free hearing is trusted: each line is
 * aligned to the words a local Whisper heard of the one mixed track, near
 * its anchor, by the essays' own alignment (`alignedIndices`,
 * `./conversation-cut`), and the
 * heard words it covers are that line's speaker's. What no line covers is
 * `unknown`, left to the voice that said it.
 *
 * The file is raw transcript (personal records, repo talk, possibly
 * secrets): it is read only from the owner's folder and never written
 * anywhere else (LSR5, `docs/conversation-essays.md`). The repo holds this
 * reader and synthetic fixtures only.
 */

import { z } from "zod"

import { alignedIndices } from "./conversation-cut"
import type { Parsed } from "./cut-list"
import type { StreamWord } from "./stream-read"

const KNOWN_LINES_SCHEMA = "stream.known-lines/1"

/** Who said a known line: the owner, or the agent's reply played aloud. */
const KNOWN_VOICES = ["owner", "agent"] as const
type KnownVoice = (typeof KNOWN_VOICES)[number]

const KnownLinesSchema = z.strictObject({
  schema: z.literal(KNOWN_LINES_SCHEMA),
  /** When the stream started, on the same clock as each line's `at`. */
  startedAt: z.iso.datetime({ offset: true }),
  lines: z
    .array(
      z.strictObject({
        at: z.iso.datetime({ offset: true }),
        who: z.enum(KNOWN_VOICES),
        text: z.string().min(1),
      })
    )
    .min(1),
})

export type KnownLines = z.infer<typeof KnownLinesSchema>

/** The known lines read, or every reason they can't be. */
export function parseKnownLines(raw: unknown): Parsed<KnownLines> {
  const parsed = KnownLinesSchema.safeParse(raw)
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        problems: parsed.error.issues.map(
          (i) => `${i.path.join(".") || "file"}: ${i.message}`
        ),
      }
}

/**
 * Where a line is looked for, around its anchor: a reply is played after it
 * is written, a dictated prompt is said before it is sent. And how much of a
 * line must be heard for it to be placed. Policy, moved with the story (C771).
 */
const KNOWN_LINES_POLICY = {
  beforeMs: 120_000,
  afterMs: 240_000,
  heardShare: 0.6,
  /** A shorter line ("Yes.") could be anyone's word near its anchor: it is not placed. */
  fewestWords: 3,
} as const

/** Who said a heard word: a known line's voice, or `unknown` where none covers it. */
type Voice = KnownVoice | "unknown"

type PlacedWord = StreamWord & {
  readonly who: Voice
  /** The known line it was placed by, by index. */
  readonly line?: number
}

export type Placed = {
  readonly words: ReadonlyArray<PlacedWord>
  /** Lines too little of which was heard near their anchor: not played, or misheard. */
  readonly unplaced: ReadonlyArray<number>
}

const ms = (iso: string): number => Date.parse(iso)

/**
 * Each heard word with who said it, by the known lines placed over it. A
 * line of at least `fewestWords` is placed when at least `heardShare` of
 * its words align with heard words inside its window, and it covers the
 * heard words from its first aligned word to its last, and as many past
 * each as it has unaligned words there. Words a placed line already covers are not
 * placed again, so lines are taken in time order.
 */
export function placeKnownLines(
  known: KnownLines,
  heard: ReadonlyArray<StreamWord>
): Placed {
  const { beforeMs, afterMs, heardShare, fewestWords } = KNOWN_LINES_POLICY
  const start = ms(known.startedAt)
  const who: Array<{ who: Voice; line?: number }> = heard.map(() => ({
    who: "unknown",
  }))
  const unplaced: Array<number> = []
  const order = known.lines
    .map((line, i) => ({ line, i }))
    .sort((a, b) => ms(a.line.at) - ms(b.line.at))
  for (const { line, i } of order) {
    const anchor = ms(line.at) - start
    const near = heard.flatMap((w, k) =>
      w.startMs >= anchor - beforeMs &&
      w.startMs <= anchor + afterMs &&
      who[k]?.line === undefined
        ? [k]
        : []
    )
    const lineWords = line.text.split(/\s+/u).filter((w) => w !== "")
    // The essays' own alignment of what was said to what was heard
    // (`alignedIndices`, `./conversation-cut`): each line word to its heard word.
    const placed = alignedIndices(
      lineWords,
      near.map((k) => heard[k] ?? { text: "" })
    )
    const keys = [...placed.keys()]
    const head = keys.length > 0 ? Math.min(...keys) : undefined
    const tail = keys.length > 0 ? Math.max(...keys) : undefined
    if (
      head === undefined ||
      tail === undefined ||
      lineWords.length < fewestWords ||
      placed.size / lineWords.length < heardShare
    ) {
      unplaced.push(i)
      continue
    }
    // A word misheard at either end ("waits" heard as "weights") is still
    // the line's: the cover reaches as many heard words past the aligned
    // ones as the line has unaligned words there.
    const first = near[Math.max(0, (placed.get(head) ?? 0) - head)]
    const last =
      near[
        Math.min(
          near.length - 1,
          (placed.get(tail) ?? 0) + (lineWords.length - 1 - tail)
        )
      ]
    if (first === undefined || last === undefined) {
      unplaced.push(i)
      continue
    }
    for (let k = first; k <= last; k++)
      if (who[k]?.line === undefined) who[k] = { who: line.who, line: i }
  }
  return {
    words: heard.map((w, k): PlacedWord => {
      const by = who[k]
      return by?.line === undefined
        ? { ...w, who: by?.who ?? "unknown" }
        : { ...w, who: by.who, line: by.line }
    }),
    unplaced: unplaced.sort((a, b) => a - b),
  }
}
