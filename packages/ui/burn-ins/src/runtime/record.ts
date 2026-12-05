/**
 * The page's side of the recording protocol (STUDIO ST15), which the
 * recorder (`apps/www/tests/record/burn-ins.ts`) drives through the page
 * global `someUiBurnIns`:
 *
 * - `load(burnIn)` checks a burn-in as the cut list carries it, for the
 *   video's `frame` (its width and height; the 9:16 short when it names
 *   none) in its scene's `layout` (the cards layout when it names none),
 *   and shows it on a stage that size, or gives every reason it can't be
 *   drawn;
 * - `seek(atMs)` shows the moment `atMs` ms into it and resolves once that
 *   moment is painted with its fonts loaded and its pictures decoded, with
 *   a key for the picture:
 *   equal keys, equal pictures, so the recorder captures a picture only
 *   when it changes, and a burn-in that holds still is captured once (while
 *   it is on screen the host never holds still: it breathes, so each of
 *   those frames is captured);
 * - `check({ burnIns, fps, frame })`, before any is recorded, gives every
 *   pair of a video's burn-ins that would draw in one region at one moment
 *   of that frame (`lib/clash.ts`; the short when it names none), each in
 *   its own `layout`, and every burn-in not drawn in each layout of the
 *   scenes it spans (`layouts`), so the renderer refuses the video instead.
 *
 * The frame is `frameAt`'s, so the recording is the preview at that moment.
 * This runtime owns the waiting; the component only draws the snapshot and
 * says when it has (`drew`).
 */

import {
  burnInName,
  frameAt,
  prepare,
  runtimeMs,
  spanProblems,
  type BurnInData,
  type BurnInFrame,
  type Prepared,
} from "@burn-ins/lib/burn-in"
import type { PlacedBurnIn } from "@burn-ins/lib/clash"
import { clashes } from "@burn-ins/lib/clash"
import {
  geometryOf,
  isLayout,
  PORTRAIT,
  type AnyGeometry,
  type FrameSize,
} from "@burn-ins/lib/geometry"
import type { Parsed } from "@burn-ins/lib/parsed"

export type RecordPorts = {
  /** Resolves once every font the page asked for has loaded. */
  readonly fontsReady: () => Promise<void>
  /** Resolves once every picture on the stage is decoded (the host's drawing). */
  readonly imagesReady: () => Promise<void>
  /** Resolves after the next paint. */
  readonly afterPaint: () => Promise<void>
}

type RecordSnapshot = {
  /** Counts what was shown, so `drew` names which. */
  readonly seq: number
  readonly frame: BurnInFrame | null
  /** The frame the stage is drawn at: the loaded burn-in's. */
  readonly geometry: AnyGeometry
}

/**
 * What the page is asked to load: a burn-in, the video's frame, and the
 * layout of the scene it is drawn over, by name, as the cut list says it.
 */
type LoadRequest = BurnInData & {
  readonly frame?: FrameSize
  readonly layout?: string
}

/**
 * A burn-in placed in the video, its layout by name, and the layouts of the
 * scenes it is drawn over (every scene's, for one over the whole video), as
 * the cut list says them.
 */
type CheckRequest = Omit<PlacedBurnIn, "layout"> & {
  readonly layout?: string
  readonly layouts?: ReadonlyArray<string>
}

export type Recorder = {
  readonly load: (
    burnIn: LoadRequest
  ) => Parsed<{ readonly runtimeMs: number | null }>
  readonly seek: (atMs: number) => Promise<string>
  readonly check: (video: {
    readonly burnIns: ReadonlyArray<CheckRequest>
    readonly fps: number
    readonly frame?: FrameSize
  }) => ReadonlyArray<string>
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => RecordSnapshot
  /** The component drew snapshot `seq`. */
  readonly drew: (seq: number) => void
}

/** The page global the recorder reaches the runtime by. */
export const RECORDER_GLOBAL = "someUiBurnIns"

export function createRecorder(ports: RecordPorts): Recorder {
  let prepared: Prepared | null = null
  let snapshot: RecordSnapshot = {
    seq: 0,
    frame: null,
    geometry: geometryOf(PORTRAIT),
  }
  /** The key of the picture on screen, once painted. */
  let shown: string | null = null
  let drawn = 0
  const waiting = new Map<number, () => void>()
  const listeners = new Set<() => void>()

  const show = (
    frame: BurnInFrame | null,
    geometry: AnyGeometry = snapshot.geometry
  ): number => {
    snapshot = { seq: snapshot.seq + 1, frame, geometry }
    shown = null
    listeners.forEach((l) => l())
    return snapshot.seq
  }

  const drawnAt = (seq: number): Promise<void> =>
    drawn >= seq
      ? Promise.resolve()
      : new Promise((resolve) => waiting.set(seq, resolve))

  return {
    load: ({
      frame = PORTRAIT,
      layout = "cards",
      ...burnIn
    }): Parsed<{ readonly runtimeMs: number | null }> => {
      if (!isLayout(layout)) {
        prepared = null
        show(null)
        return { ok: false, problems: [`no such layout: ${layout}`] }
      }
      const p = prepare(burnIn, frame, layout)
      prepared = p.ok ? p.value : null
      show(null, p.ok ? geometryOf(frame, layout) : snapshot.geometry)
      return p.ok ? { ok: true, value: { runtimeMs: runtimeMs(p.value) } } : p
    },
    seek: async (atMs): Promise<string> => {
      if (prepared === null) throw new Error("nothing is loaded")
      const frame = frameAt(prepared, atMs)
      const key = JSON.stringify(frame)
      if (key === shown) return key
      const seq = show(frame)
      await drawnAt(seq)
      await ports.afterPaint()
      await ports.fontsReady()
      await ports.imagesReady()
      await ports.afterPaint()
      // A newer seek may have replaced this frame while it waited.
      if (snapshot.seq === seq) shown = key
      return key
    },
    check: ({ burnIns, fps, frame = PORTRAIT }): ReadonlyArray<string> => {
      // A layout the page doesn't know is refused here, by name, rather
      // than skipped as a burn-in `clashes` can't prepare.
      const unknown = burnIns.flatMap((b) =>
        [b.layout, ...(b.layouts ?? [])].flatMap((l) =>
          l === undefined || isLayout(l)
            ? []
            : [`${burnInName(b)}: no such layout: ${l}`]
        )
      )
      if (unknown.length > 0) return [...new Set(unknown)]
      // One over scenes of several layouts is drawn in each of them.
      const unspanned = burnIns.flatMap((b) =>
        spanProblems(
          b,
          isLayout(b.layout) ? b.layout : "cards",
          (b.layouts ?? []).filter(isLayout),
          frame
        )
      )
      if (unspanned.length > 0) return unspanned
      return clashes(
        burnIns.map(({ layout, layouts: _spans, ...b }) =>
          isLayout(layout) ? { ...b, layout } : b
        ),
        fps,
        frame
      )
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,
    drew: (seq): void => {
      drawn = Math.max(drawn, seq)
      for (const [s, resolve] of waiting) {
        if (s <= drawn) {
          waiting.delete(s)
          resolve()
        }
      }
    },
  }
}

export const browserRecordPorts: RecordPorts = {
  fontsReady: async () => {
    await document.fonts.ready
  },
  imagesReady: async () => {
    // The stage's pictures only: a broken one fails the seek, as it should.
    const stage = document.querySelectorAll<HTMLImageElement>(
      "[data-burn-ins-recorder] img"
    )
    await Promise.all(Array.from(stage, (img) => img.decode()))
  },
  afterPaint: () =>
    new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }),
}
