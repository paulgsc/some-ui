/**
 * How often the characters come on screen in an essay, and how alike their
 * entrances are (C2969). An entrance is noticed because it is a change (the
 * owner, 2026-12-23: "the brain responds to change"), so one that keeps
 * coming in the same way stops being one. This only counts, for the script's
 * author to read: how much is too much is theirs to judge.
 */

import { HOST_CHARACTERS } from "@some-ui/styles/brand/host"

import type { CastFraming } from "./cast-framing"

/** How many entrances alike in a row are said. Policy, moved with the story (C771). */
export const RHYTHM_POLICY = { alikeFrom: 4 } as const

/** Who is there, how large and on which side, as one string to compare and to read. */
const look = (framing: CastFraming): string =>
  HOST_CHARACTERS.flatMap((who) => {
    const f = framing[who]
    return f === undefined ? [] : [`${who} ${f.shot} ${f.placement}`]
  }).join(", ")

/** One line's scene: the line, and who is on screen in it. */
export type EnteredScene = {
  readonly id: string
  readonly framing: CastFraming
}

/** What an author is told of an essay's entrances, a line each. */
export function castRhythm(
  scenes: ReadonlyArray<EnteredScene>
): ReadonlyArray<string> {
  // An entrance is a scene that shows someone who wasn't there just before.
  const entrances = scenes.filter(({ framing }, i) => {
    const before = scenes[i - 1]?.framing ?? {}
    return HOST_CHARACTERS.some(
      (who) => framing[who] !== undefined && before[who] === undefined
    )
  })
  const runs: Array<Array<EnteredScene>> = []
  for (const scene of entrances) {
    const run = runs.at(-1)
    const last = run?.at(-1)
    if (run && last && look(last.framing) === look(scene.framing))
      run.push(scene)
    else runs.push([scene])
  }
  const there = scenes.filter(({ framing }) => look(framing) !== "").length
  return [
    `entrances: ${String(entrances.length)}; lines with a character on screen: ${String(there)} of ${String(scenes.length)}`,
    ...runs
      .filter((run) => run.length >= RHYTHM_POLICY.alikeFrom)
      .map(
        (run) =>
          `${String(run.length)} entrances in a row look the same, at ${run.map((s) => s.id).join(", ")}: ${look(run[0]?.framing ?? {})}`
      ),
  ]
}
