/**
 * Two burn-ins of one video never draw in the same region at the same
 * moment (STUDIO ST15). What a burn-in claims is read from what it draws, frame by frame
 * (`frameAt`, `boxesOf`), so a kind whose place changes over its run (the
 * authorship mark: its intro and end card in the header and body, the
 * gutter between) claims only where it is at each moment.
 *
 * Each burn-in is read in its own scene's layout (`./geometry`). Burn-ins of
 * two scenes are never up together, but one over the whole video is up with
 * every scene's, whatever layouts they are in. So two burn-ins clash when a
 * region one draws in overlaps a region the other draws in, each region
 * taken in its own burn-in's layout. Within one layout that is the same
 * region, since a layout's regions never overlap; across layouts it is any
 * two that share ground (a cards caption band under a sideline disclosure).
 */

import type { BurnInData, Prepared } from "./burn-in"
import { boxesOf, burnInName, frameAt, prepare } from "./burn-in"
import {
  geometryOf,
  overlaps,
  type AnyGeometry,
  type Box,
  type FrameSize,
  type Layout,
} from "./geometry"

/** A burn-in placed in a video, as the renderer asks to record it. */
export type PlacedBurnIn = BurnInData & {
  /** The video's frame it starts on, and how many frames it lasts. */
  readonly startFrame: number
  readonly frames: number
  /** The layout of the scene it is drawn over; the cards layout unless it says. */
  readonly layout?: Layout
}

type Claimed = { readonly name: string; readonly box: Box }

/** The regions a burn-in draws in, `atMs` into its run, with their boxes. */
function regionsAt(
  g: AnyGeometry,
  p: Prepared,
  atMs: number
): ReadonlyArray<Claimed> {
  const boxes = boxesOf(frameAt(p, atMs))
  return Object.entries(g.regions)
    .filter(([, region]) => boxes.some((box) => overlaps(box, region)))
    .map(([name, box]) => ({ name, box }))
}

/** The names of the regions either claims where the two share ground. */
function sharedGround(
  mine: ReadonlyArray<Claimed>,
  theirs: ReadonlyArray<Claimed>
): ReadonlyArray<string> {
  const names = new Set<string>()
  for (const m of mine)
    for (const t of theirs)
      if (overlaps(m.box, t.box)) {
        names.add(m.name)
        names.add(t.name)
      }
  return [...names]
}

/**
 * Every pair of `burnIns` that draw in one region at one frame, each said
 * once, with where and when, in the video's `frame`; empty when none do. A
 * burn-in that can't be drawn at all, or a frame burn-ins aren't drawn for,
 * is left to the recorder's `load`, which says why.
 */
export function clashes(
  burnIns: ReadonlyArray<PlacedBurnIn>,
  fps: number,
  frame: FrameSize
): ReadonlyArray<string> {
  const ready = burnIns.flatMap((b) => {
    const layout = b.layout ?? "cards"
    const p = prepare(b, frame, layout)
    return p.ok ? [{ b, p: p.value, g: geometryOf(frame, layout) }] : []
  })
  const problems: Array<string> = []
  for (const [i, one] of ready.entries()) {
    for (const other of ready.slice(i + 1)) {
      const from = Math.max(one.b.startFrame, other.b.startFrame)
      const to = Math.min(
        one.b.startFrame + one.b.frames,
        other.b.startFrame + other.b.frames
      )
      for (let f = from; f < to; f++) {
        const mine = regionsAt(
          one.g,
          one.p,
          ((f - one.b.startFrame) * 1000) / fps
        )
        const theirs = regionsAt(
          other.g,
          other.p,
          ((f - other.b.startFrame) * 1000) / fps
        )
        const shared = sharedGround(mine, theirs)
        if (shared.length > 0) {
          problems.push(
            `${burnInName(one.b)} and ${burnInName(other.b)} both draw in the ${shared.join(" and ")} at ${(f / fps).toFixed(2)} s`
          )
          break
        }
      }
    }
  }
  return problems
}
