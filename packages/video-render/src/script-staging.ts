/**
 * A script read as a play, before anything is voiced or drawn: its chapters
 * folded onto the lines that open them, which line has each chapter's card,
 * whose voice each line is in, and what must change before it can be staged
 * (`castReasons`, C2966). `record:explainer` asks
 * before it voices a line, and `record:conversation-script` before it cuts.
 */

import type { CastVoice } from "./cast-lines"
import { introductions, scriptProblems } from "./cast-reason"
import type { FramePoint, ReasonedLine } from "./cast-reason"

/** A line of a script, as far as its staging is concerned (`record:conversation-script`'s schema has it whole). */
export type ScriptLine = {
  readonly n: number
  /** Tin Bird, the sparrow or a guide's copy of the owner, or the owner's own take. */
  readonly who: "tb" | "sp" | "mo"
  /** What it says, or the words shown for a take. */
  readonly said?: string | undefined
  readonly shown?: string | undefined
  readonly card?: { readonly kind: string } | undefined
  readonly point?:
    | (FramePoint & { readonly on?: string | undefined })
    | undefined
}

/** A chapter's row, before the line that opens it. */
export type ScriptChapter = { readonly chapter: string; readonly sub: string }

/** A chapter: the line that opens it, and what its card says. */
export type OpenedChapter = {
  readonly at: string
  readonly title: string
  readonly sub: string
}

/** A line's name, by its number. */
export const lineId = (n: number): string => `t${String(n).padStart(3, "0")}`

const isChapter = (row: object): row is ScriptChapter => "chapter" in row

/** The script's turns, each chapter folded into the turn that opens it. */
export function foldChapters<T extends ScriptLine>(
  rows: ReadonlyArray<T | ScriptChapter>
): {
  readonly turns: ReadonlyArray<T>
  readonly chapters: ReadonlyArray<OpenedChapter>
} {
  const turns: Array<T> = []
  const chapters: Array<OpenedChapter> = []
  let open: ScriptChapter | null = null
  for (const row of rows) {
    if (isChapter(row)) {
      open = row
      continue
    }
    if (open !== null)
      chapters.push({ at: lineId(row.n), title: open.chapter, sub: open.sub })
    open = null
    turns.push(row)
  }
  return { turns, chapters }
}

/** Whose voice a turn is in: an `sp` line is the agent's sparrow's, unless it is the owner's copy, a guide's. */
export const voiceOfLine = (turn: ScriptLine, guide: boolean): CastVoice => {
  if (turn.who === "sp") return guide ? "copy" : "other"
  return turn.who === "mo" ? "owner" : "agent"
}

/** Whether an agent's line is a question (an owner's span shows no text to tell). */
export const asks = (turn: ScriptLine): boolean =>
  turn.who !== "mo" && turn.said?.trim().endsWith("?") === true

/** A word as a script and a hearing are compared by: its letters and digits alone. */
const wordKey = (word: string): string =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/** Which of `words` a line points on: `on`, or the first; -1 when it doesn't say `on`. */
export function pointedWord(
  words: ReadonlyArray<string>,
  on: string | undefined
): number {
  if (on === undefined) return 0
  const key = wordKey(on)
  return key === "" ? -1 : words.findIndex((w) => wordKey(w) === key)
}

export type StagedScript = {
  readonly lines: ReadonlyArray<ReasonedLine>
  /** The turn each chapter's card is on, in the chapters' order; null for a chapter of introductions alone. */
  readonly chapterTurns: ReadonlyArray<string | null>
  readonly problems: ReadonlyArray<string>
}

/**
 * The script staged. A chapter's card is on the line that opens it or, where
 * that one introduces a character, on the next that doesn't. In a `guide`, an
 * `sp` line is the copy of the owner's voice.
 */
export function stageScript(
  turns: ReadonlyArray<ScriptLine>,
  chapters: ReadonlyArray<OpenedChapter>,
  guide: boolean
): StagedScript {
  const introduced = introductions(turns.map((t) => voiceOfLine(t, guide)))
  const opens = chapters.map((c) =>
    turns.findIndex((t) => lineId(t.n) === c.at)
  )
  const problems: Array<string> = []
  const chapterTurns = opens.map((from, i) => {
    const to = opens[i + 1] ?? turns.length
    const at = turns.findIndex(
      (_, k) => k >= from && k < to && !introduced.has(k)
    )
    const turn = turns[at]
    if (turn === undefined) return null
    if (turn.card !== undefined)
      problems.push(
        `${lineId(turn.n)}: its chapter's card is on this line: move its own card to another`
      )
    return lineId(turn.n)
  })
  const lines = turns.map((t): ReasonedLine => ({
    id: lineId(t.n),
    voice: voiceOfLine(t, guide),
    asks: asks(t),
    shows: t.card !== undefined || chapterTurns.includes(lineId(t.n)),
    ...(t.card?.kind === "walk" ? { walks: true } : {}),
    ...(t.point === undefined ? {} : { point: t.point }),
  }))
  const unsaid = turns.flatMap((t) => {
    const said = t.who === "mo" ? t.shown : t.said
    const on = t.point?.on
    return on === undefined ||
      said === undefined ||
      pointedWord(said.split(/\s+/u), on) !== -1
      ? []
      : [unsaidPoint(lineId(t.n), on)]
  })
  return {
    lines,
    chapterTurns,
    problems: [...problems, ...scriptProblems(lines), ...unsaid],
  }
}

/** A line that points on a word it doesn't say. */
export const unsaidPoint = (line: string, on: string): string =>
  `${line}: it points on "${on}", a word it doesn't say`
