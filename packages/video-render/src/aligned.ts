/**
 * A script's words timed from a hearing of its take (PDIP6, #3669). For a
 * voice that gives no word times (Chatterbox, #3661), a hearing of the take
 * (faster-whisper, as `hearings.ts`' session hearing is) gives the times
 * and the script gives the words, so captions and mouths show what was
 * written, never how the hearer spelled it.
 *
 * - **Lined up as `hearings.ts` lines up two hearings:** both sides read by
 *   `heard.ts` `tokenized` (`nine percent`, `9%` and `9 %` alike), one
 *   longest alignment by word (`lcsAlignment`), cut into the words both
 *   have and the gaps where they part (`segmentsOf`).
 * - **A script word the hearing matched** takes the times of the heard
 *   words it matched. Script words one heard word matched (`nine percent`
 *   as `9%`) share its stretch by letters.
 * - **A run nothing matched** shares, by letters and in order, the stretch
 *   the hearing heard other words in there (`That` for `Bet`), or else the
 *   stretch between the timed words around it: from the take's start
 *   before the first, and up to `takeMs` (else the hearing's end) after the
 *   last.
 * - **A word one side says and the other doesn't** is a difference, `%`
 *   included: `9%` is said `nine percent`, so a hearing of only `9` missed a
 *   word.
 * - **Where the two differ**, fillers aside, it is listed (`differs`), with
 *   where it starts in the take: the short-line guard. Turbo read "Bet one"
 *   as "That one"; a line with a difference is re-worded or re-seeded
 *   before it is used.
 *
 * The hearing is taken as it comes, in order; times that overlap or go
 * back are held to the word before, never reordered.
 */

import { lcsAlignment } from "@some-ui/core-utils"

import type { TimedWord } from "./cut-list"
import type { HeardWord, Token } from "./heard"
import { differs, rawOf, segmentsOf, tokenized } from "./heard"

/** Where a hearing and its script part: what each says there, and from when in the take. */
type Difference = {
  readonly said: string
  readonly heard: string
  readonly atMs: number
}

export type Aligned = {
  /** Each of the script's words, in order, timed on the take's clock. */
  readonly words: ReadonlyArray<TimedWord>
  /** Each stretch where the hearing differs from the script, in order. */
  readonly differs: ReadonlyArray<Difference>
}

const textOf = (
  words: ReadonlyArray<string>,
  tokens: ReadonlyArray<Token>
): string =>
  rawOf(tokens)
    .map((at) => words[at] ?? "")
    .join(" ")

/**
 * `script`'s words timed from `heard`, a hearing of its take `takeMs` long,
 * and where the two differ.
 */
export function aligned(
  script: string,
  heard: ReadonlyArray<HeardWord>,
  takeMs?: number
): Aligned {
  const words = script.split(/\s+/u).filter((w) => w !== "")
  const said = heard.map((w) => w.text)
  const segments = segmentsOf(
    lcsAlignment(tokenized(words), tokenized(said), (a, b) => a.word === b.word)
  )

  // Each script word's times, from the heard words its tokens matched; and
  // for a word in a gap, the stretch the gap's heard words take, if any.
  const span = words.map(() => ({ startMs: Infinity, endMs: -Infinity }))
  const gapOf = new Map<number, { from: number; to: number }>()
  for (const segment of segments) {
    if (segment.kind !== "both") {
      const theirs = rawOf(segment.b)
      const first = heard[theirs[0] ?? -1]
      const last = heard[theirs.at(-1) ?? -1]
      if (first !== undefined && last !== undefined)
        for (const at of rawOf(segment.a))
          gapOf.set(at, { from: first.startMs, to: last.endMs })
      continue
    }
    const from = heard[segment.b.first]?.startMs ?? 0
    const to = heard[segment.b.last]?.endMs ?? from
    for (let i = segment.a.first; i <= segment.a.last; i += 1) {
      const s = span[i]
      if (s === undefined) continue
      s.startMs = Math.min(s.startMs, from)
      s.endMs = Math.max(s.endMs, to)
    }
  }

  // Words that share a stretch take it by letters: script words one heard
  // word matched, or a run nothing matched, between the timed words around it.
  const end = takeMs ?? heard.at(-1)?.endMs ?? 0
  const isTimed = (k: number): boolean =>
    Number.isFinite(span[k]?.startMs ?? Infinity)
  const timed: Array<TimedWord> = []
  for (let i = 0; i < words.length; ) {
    const s = span[i]
    const before = timed.at(-1)?.endMs ?? 0
    let j = i + 1
    let from: number
    let to: number
    if (s !== undefined && isTimed(i)) {
      while (
        j < words.length &&
        span[j]?.startMs === s.startMs &&
        span[j]?.endMs === s.endMs
      )
        j += 1
      from = Math.max(s.startMs, before)
      to = Math.max(s.endMs, from)
    } else {
      while (j < words.length && !isTimed(j)) j += 1
      // Where the hearing heard something else there, the run takes its
      // stretch; else the stretch between the timed words around it.
      const heardThere = gapOf.get(i)
      from = Math.max(before, heardThere?.from ?? before)
      to = Math.max(from, heardThere?.to ?? span[j]?.startMs ?? end)
    }
    const run = words.slice(i, j)
    const letters = run.reduce((n, w) => n + w.length, 0)
    let at = from
    for (const w of run) {
      const next = at + ((to - from) * w.length) / letters
      timed.push({ text: w, startMs: Math.round(at), endMs: Math.round(next) })
      at = next
    }
    i = j
  }

  const differences = segments.flatMap((segment) => {
    if (segment.kind === "both" || !differs(segment)) return []
    const ours = rawOf(segment.a)
    const theirs = rawOf(segment.b)
    const atMs =
      theirs[0] !== undefined
        ? (heard[theirs[0]]?.startMs ?? 0)
        : (timed[ours[0] ?? 0]?.startMs ?? 0)
    return [
      {
        said: textOf(words, segment.a),
        heard: textOf(said, segment.b),
        atMs: Math.round(atMs),
      },
    ]
  })
  return { words: timed, differs: differences }
}
