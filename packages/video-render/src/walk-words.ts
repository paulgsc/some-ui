/**
 * A walk played in step with the line said over it (C2742, #2980): each tap
 * the line names lands as its name is said, so a viewer hears "tap Practice"
 * and sees it. What the line doesn't name (a scroll, a screen waited for)
 * keeps its share of the walk's own time between the taps around it.
 *
 * A tap is named by its step's label, whose words are looked for in the line
 * in the walk's order, each after the one before; a label the line never
 * says is timed like any other step. A tap after the walk's last screen leads
 * out of the part shown: it is shown only where the line names it.
 *
 * Every screen is given its moment, whatever the line says: at least
 * `leastMs`, or an even share of a scene too short for that. So a scene
 * plays exactly the steps its script names, and may play them faster than
 * the pace the composition holds a walk with no words to (C1427).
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
 * it lands, each screen stays at least `leastMs`, and the last is held at
 * least `restMs`, so the end can be seen.
 */
export const WALK_WORDS_POLICY = {
  leadMs: 400,
  leastMs: 450,
  restMs: 900,
} as const

const bare = (word: string): string =>
  word
    .toLowerCase()
    .replaceAll("’", "'")
    .replaceAll(/[^\p{L}\p{N}']/gu, "")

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

/** A walk's time and the scene's, the same moment. */
type Anchor = { readonly walkMs: number; readonly sceneMs: number }

/** `at` moved from the walk's time to the scene's, between the two anchors around it. */
function moved(at: number, anchors: ReadonlyArray<Anchor>): number {
  const after = anchors.findIndex((a) => a.walkMs >= at)
  const b = anchors[after]
  const a = anchors[after - 1]
  if (b === undefined || a === undefined || b.walkMs === a.walkMs)
    return b?.sceneMs ?? anchors.at(-1)?.sceneMs ?? 0
  const share = (at - a.walkMs) / (b.walkMs - a.walkMs)
  return a.sceneMs + share * (b.sceneMs - a.sceneMs)
}

/** `wanted` in order and inside 0 to `last`, each at least `least` after the one before. */
function spaced(
  wanted: ReadonlyArray<number>,
  last: number,
  least: number
): ReadonlyArray<number> {
  const out: Array<number> = []
  for (const at of wanted)
    out.push(out.length === 0 ? 0 : Math.max(at, (out.at(-1) ?? 0) + least))
  for (let i = out.length - 1; i > 0; i--)
    out[i] = Math.min(out[i] ?? 0, last - (out.length - 1 - i) * least)
  for (let i = out.length - 2; i > 0; i--)
    out[i] = Math.min(out[i] ?? 0, (out[i + 1] ?? 0) - least)
  return out.map((at) => Math.max(0, Math.round(at)))
}

/** `walk` on a scene of `lengthMs` in step with `words`, its timeline the scene's own. */
export function walkInStep(
  walk: WalkFile,
  words: ReadonlyArray<SaidWord>,
  lengthMs: number
): WalkFile {
  const { leadMs, leastMs, restMs } = WALK_WORDS_POLICY
  const last = Math.max(0, lengthMs - restMs)
  const end = walk.snips.at(-1)?.atMs ?? 0
  /** Each tap's screen in the walk, and when the line names the tap. */
  let next = 0
  const taps = walk.taps.map((tap) => {
    const said = saidAt(tap.label, words, next)
    if (said !== null) next = said.next
    return {
      tap,
      screen: walk.snips.findIndex((s) => s.atMs > tap.atMs),
      saidMs: said?.atMs ?? null,
    }
  })
  const named: Array<Anchor> = [{ walkMs: 0, sceneMs: 0 }]
  for (const { screen, saidMs } of taps) {
    const walkMs = walk.snips[screen]?.atMs
    if (walkMs === undefined || saidMs === null) continue
    named.push({ walkMs, sceneMs: saidMs + leadMs })
  }
  const tail = named.at(-1) ?? { walkMs: 0, sceneMs: 0 }
  // The rest of the steps at the walk's own pace, or faster to fit.
  if (end > tail.walkMs)
    named.push({
      walkMs: end,
      sceneMs: Math.min(last, tail.sceneMs + end - tail.walkMs),
    })
  const at = spaced(
    walk.snips.map((s) => moved(s.atMs, named)),
    last,
    Math.min(leastMs, last / Math.max(1, walk.snips.length - 1))
  )
  return {
    ...walk,
    snips: walk.snips.map((s, i) => ({ ...s, atMs: at[i] ?? 0 })),
    taps: taps.flatMap(({ tap, screen, saidMs }) => {
      const comes = at[screen]
      if (comes === undefined)
        return saidMs !== null && saidMs > (at.at(-1) ?? 0) && saidMs < lengthMs
          ? [{ ...tap, atMs: Math.round(saidMs) }]
          : []
      const before = at[screen - 1] ?? 0
      return [{ ...tap, atMs: Math.max(before, comes - leadMs) }]
    }),
    lengthMs,
  }
}
