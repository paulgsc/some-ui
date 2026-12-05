/**
 * A script's words timed from a hearing of its take (PDIP6, #3669). For a
 * voice that gives no word times (Chatterbox, #3661), a hearing of the take
 * (faster-whisper, as `hearings.ts`' session hearing is) gives the times
 * and the script gives the words, so captions and mouths show what was
 * written, never what the hearer spelled.
 *
 * - **Lined up as `hearings.ts` lines up two hearings:** both sides read by
 *   `heard.ts` `tokenized` (`nine percent` and `9%` alike), then one longest
 *   alignment by word (`lcsAlignment`).
 * - **A script word the hearing matched** takes the times of the heard
 *   words it matched.
 * - **One it didn't** is laid in the stretch between the matched words
 *   around it, each its share by its letters, so a misheard word keeps its
 *   place and order.
 * - **Where the two differ**, fillers aside, it is listed (`differs`): the
 *   short-line guard. Turbo read "Bet one" as "That one"; a line with a
 *   difference is re-worded or re-seeded before it is used.
 *
 * Pure: the cost is the two sides' word counts multiplied.
 */

import { lcsAlignment } from "@some-ui/core-utils"

import type { TimedWord } from "./cut-list"
import type { HeardWord, Token } from "./heard"
import { tokenized } from "./heard"
import { FILLERS } from "./hearings"

/** Where a hearing and its script part: what the script says there, and what was heard. */
type Difference = { readonly said: string; readonly heard: string }

export type Aligned = {
  /** Each of the script's words, in order, timed on the take's clock. */
  readonly words: ReadonlyArray<TimedWord>
  /** Each stretch where the hearing differs from the script, in order. */
  readonly differs: ReadonlyArray<Difference>
}

/** A word's pieces as compared: `9%` is `9` and `percent`, each from the same word. */
function piecesOf(words: ReadonlyArray<string>): {
  readonly raw: ReadonlyArray<string>
  readonly of: ReadonlyArray<number>
} {
  const raw: Array<string> = []
  const of: Array<number> = []
  words.forEach((w, i) => {
    const percent = /^(.*\d)%([^\p{L}\p{N}]*)$/u.exec(w)
    const parts =
      percent === null ? [w] : [percent[1] ?? "", `percent${percent[2] ?? ""}`]
    for (const p of parts) {
      raw.push(p)
      of.push(i)
    }
  })
  return { raw, of }
}

/** Each token with the first and last word (not piece) it came from. */
const tokensOf = (words: ReadonlyArray<string>): ReadonlyArray<Token> => {
  const { raw, of } = piecesOf(words)
  return tokenized(raw).map((t) => ({
    word: t.word,
    first: of[t.first] ?? 0,
    last: of[t.last] ?? 0,
  }))
}

const isFiller = (t: Token): boolean => FILLERS.has(t.word)

/** The words `from`..`to` of `words`, joined. */
const textOf = (
  words: ReadonlyArray<string>,
  tokens: ReadonlyArray<Token>
): string => {
  const at = [...new Set(tokens.flatMap((t) => [t.first, t.last]))]
  const from = Math.min(...at)
  const to = Math.max(...at)
  return tokens.length === 0 ? "" : words.slice(from, to + 1).join(" ")
}

/**
 * `script`'s words timed from `heard`, a hearing of its take, and where the
 * two differ. With nothing heard, no word is timed and the whole line
 * differs.
 */
export function aligned(
  script: string,
  heard: ReadonlyArray<HeardWord>
): Aligned {
  const words = script.split(/\s+/u).filter((w) => w !== "")
  if (heard.length === 0)
    return {
      words: [],
      differs: words.length > 0 ? [{ said: script.trim(), heard: "" }] : [],
    }
  const ours = tokensOf(words)
  const theirs = tokensOf(heard.map((w) => w.text))
  const steps = lcsAlignment(ours, theirs, (a, b) => a.word === b.word)

  // Each script word's times, from the heard words its tokens matched.
  const span = words.map(() => ({ startMs: Infinity, endMs: -Infinity }))
  const differs: Array<Difference> = []
  let gap: { ours: Array<Token>; theirs: Array<Token> } = {
    ours: [],
    theirs: [],
  }
  const close = (): void => {
    const counts = [...gap.ours, ...gap.theirs].some((t) => !isFiller(t))
    if (counts)
      differs.push({
        said: textOf(
          words,
          gap.ours.filter((t) => !isFiller(t))
        ),
        heard: textOf(
          heard.map((w) => w.text),
          gap.theirs.filter((t) => !isFiller(t))
        ),
      })
    gap = { ours: [], theirs: [] }
  }
  for (const step of steps) {
    if (step.kind === "both") {
      close()
      const from = heard[step.b.first]
      const to = heard[step.b.last]
      for (let i = step.a.first; i <= step.a.last; i += 1) {
        const s = span[i]
        if (s === undefined || from === undefined || to === undefined) continue
        s.startMs = Math.min(s.startMs, from.startMs)
        s.endMs = Math.max(s.endMs, to.endMs)
      }
    } else if (step.kind === "a") gap.ours.push(step.a)
    else gap.theirs.push(step.b)
  }
  close()

  // Words that share a stretch take it by letters: script words one heard
  // word matched (`nine percent` as `9%`), or a run no match timed, laid
  // between the timed words around it.
  const first = heard[0]?.startMs ?? 0
  const last = heard.at(-1)?.endMs ?? first
  const isTimed = (k: number): boolean =>
    Number.isFinite(span[k]?.startMs ?? Infinity)
  const timed: Array<TimedWord> = []
  for (let i = 0; i < words.length; ) {
    const s = span[i]
    let j = i + 1
    let from: number
    let to: number
    const before = timed.at(-1)?.endMs ?? first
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
      from = before
      to = Math.max(from, span[j]?.startMs ?? last)
    }
    const run = words.slice(i, j)
    const letters = run.reduce((n, w) => n + w.length, 0)
    let at = from
    for (const w of run) {
      const end = at + ((to - from) * w.length) / letters
      timed.push({ text: w, startMs: Math.round(at), endMs: Math.round(end) })
      at = end
    }
    i = j
  }
  return { words: timed, differs }
}
