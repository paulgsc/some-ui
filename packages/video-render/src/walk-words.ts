/**
 * A walk played in step with the line said over it (C2742, #2980): each tap
 * the line names lands as its name is said, so a viewer hears "tap Practice"
 * and sees it. What the line doesn't name (a scroll, a screen waited for)
 * keeps its share of the walk's own time between the taps around it.
 *
 * A tap is named by its step's label, whose words are looked for in the line
 * in the walk's order, each after the one before; a label the line never
 * says is timed like any other step.
 *
 * Pure: `./turn-pictures` lays what it returns over the scene.
 */

import type { WalkFile } from "./walk"

/** A word said, in ms into the scene. */
export type SaidWord = {
  readonly text: string
  readonly startMs: number
  readonly endMs: number
}

/**
 * How a walk keeps step (C771: policy): a tap's screen comes `leadMs` after
 * it lands, as the runner leaves it, and the scene's last screen is held at
 * least `restMs`, so the end can be seen.
 */
export const WALK_WORDS_POLICY = { leadMs: 400, restMs: 900 } as const

const bare = (word: string): string =>
  word.toLowerCase().replaceAll(/[^a-z0-9']/gu, "")

/** When `label` starts being said, from word `from` on, and the word after it; null when it isn't. */
function saidAt(
  label: string,
  words: ReadonlyArray<SaidWord>,
  from: number
): { readonly atMs: number; readonly next: number } | null {
  const wanted = label.split(/\s+/u).map(bare).filter(Boolean)
  if (wanted.length === 0) return null
  for (let i = from; i + wanted.length <= words.length; i++)
    if (wanted.every((w, k) => bare(words[i + k]?.text ?? "") === w))
      return { atMs: words[i]?.startMs ?? 0, next: i + wanted.length }
  return null
}

/** `at` moved from the walk's time to the scene's, between the two anchors around it. */
function moved(
  at: number,
  anchors: ReadonlyArray<readonly [number, number]>
): number {
  for (let i = 1; i < anchors.length; i++) {
    const [w0, s0] = anchors[i - 1] ?? [0, 0]
    const [w1, s1] = anchors[i] ?? [0, 0]
    if (at <= w1)
      return w1 === w0
        ? s1
        : Math.round(s0 + ((at - w0) * (s1 - s0)) / (w1 - w0))
  }
  return anchors.at(-1)?.[1] ?? at
}

/** `walk` on a scene of `lengthMs` in step with `words`, its timeline the scene's own. */
export function walkInStep(
  walk: WalkFile,
  words: ReadonlyArray<SaidWord>,
  lengthMs: number
): WalkFile {
  const { leadMs, restMs } = WALK_WORDS_POLICY
  const last = Math.max(0, lengthMs - restMs)
  const anchors: Array<readonly [number, number]> = [[0, 0]]
  let next = 0
  for (const tap of walk.taps) {
    const said = saidAt(tap.label, words, next)
    if (said === null || said.atMs >= last) continue
    // Two names said close together still leave each screen its moment.
    const before = anchors.at(-1)?.[1] ?? 0
    anchors.push([tap.atMs, Math.max(said.atMs, before + leadMs)])
    next = said.next
  }
  const end = walk.snips.at(-1)?.atMs ?? 0
  const lastAnchor = anchors.at(-1) ?? [0, 0]
  // The rest of the steps in what is left, at the walk's own pace or faster.
  if (end > lastAnchor[0])
    anchors.push([
      end,
      Math.min(last, lastAnchor[1] + (end - lastAnchor[0])) > lastAnchor[1]
        ? Math.min(last, lastAnchor[1] + (end - lastAnchor[0]))
        : lastAnchor[1] + leadMs,
    ])
  return {
    ...walk,
    snips: walk.snips.map((s) => ({ ...s, atMs: moved(s.atMs, anchors) })),
    taps: walk.taps.map((t) => ({ ...t, atMs: moved(t.atMs, anchors) })),
    lengthMs,
  }
}
