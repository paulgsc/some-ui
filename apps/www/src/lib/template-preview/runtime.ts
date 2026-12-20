/**
 * A template's preview (SFEED12, #2757): the runtime that owns home's
 * requests and the phone's copy of one template's preview, so the page only
 * reads a snapshot and says what was pressed (R1). Every port resolves; what
 * each answer means is `./model`'s.
 *
 * - **The read** happens on open, a drag down, Try again, and once after
 *   Preview. Nothing reads on a clock: the page says how far home has got
 *   when it is read. A read that finds a newer preview, or none, lets the
 *   phone's copy of the old one go. A read, or its look for a kept copy,
 *   that lands after a newer read changes nothing.
 * - **Preview** asks home once; a press while one is asked does nothing.
 * - **Watch** brings the ready preview over as Studio's feed videos bring an
 *   episode (`bringVideo`). Each Watch is its own run, stopped once a read
 *   lets its preview go.
 */
import type { PartAsked } from "@/lib/call-videos/model"
import { bringVideo, keptCopy } from "@/lib/call-videos/parts"
import type { VideoFiles } from "@/lib/call-videos/runtime"

import type { HomeState, MakeAsked, PreviewEvent, PreviewState } from "./model"
import { INITIAL, readyPreview, step } from "./model"

export type PreviewPorts = {
  read: () => Promise<HomeState>
  make: () => Promise<MakeAsked>
  /** Bytes `start` to `end` of preview `id`'s video. */
  part: (id: string, start: number, end: number) => Promise<PartAsked>
  files: VideoFiles
  partBytes: number
}

export type TemplatePreview = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => PreviewState
  /** Reads home's preview; false when home didn't answer or couldn't be read. */
  open: () => Promise<boolean>
  make: () => Promise<void>
  watch: () => Promise<void>
  /**
   * Stops the preview coming in (WT1): back to Watch, and the part the
   * phone wrote goes, as when a read lets a preview go.
   */
  stop: () => void
  seen: () => void
}

export function createTemplatePreview(ports: PreviewPorts): TemplatePreview {
  let state = INITIAL
  const listeners = new Set<() => void>()
  const dispatch = (event: PreviewEvent): void => {
    state = step(state, event)
    for (const listener of listeners) listener()
  }
  /** The Watch running now, by a number no other has; 0 while none. */
  let run = 0
  let runs = 0
  /** The last Watch, stopped or not, so a new one starts after its writes. */
  let last: Promise<void> = Promise.resolve()
  /** The newest read, so an older one landing after it changes nothing. */
  let reads = 0

  const open = async (): Promise<boolean> => {
    reads += 1
    const asOf = reads
    dispatch({ type: "readAsked" })
    const home = await ports.read()
    const answered =
      home.kind !== "away" && home.kind !== "busy" && home.kind !== "unreadable"
    if (asOf !== reads) return answered
    // The copy held as the read lands, a Watch pressed during it included.
    const had = state.fetch?.id ?? null
    dispatch({ type: "readEnded", home })
    if (had !== null && state.fetch === null) {
      // Home holds a newer preview, or none: stop the old one's Watch, and
      // let the phone's copy of it go (a running Watch does so itself).
      if (run === 0) {
        await ports.files.remove(had)
      } else {
        run = 0
      }
    }
    const ready = readyPreview(state)
    if (ready?.bytes === undefined) return answered
    const now = state.fetch?.fetch
    if (now?.kind === "fetching") return answered
    const where = await keptCopy(ports.files, ready.id, ready.bytes)
    if (asOf !== reads || state.fetch?.fetch !== now) return answered
    if (where !== null) {
      dispatch({
        type: "fetchMoved",
        id: ready.id,
        fetch: { kind: "ready", ...where },
      })
    } else if (now?.kind === "ready") {
      // Android may clear the cache while the app stays open.
      dispatch({ type: "fetchForgotten" })
    }
    return answered
  }

  return {
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => state,

    open,

    async make(): Promise<void> {
      if (state.asking) return
      dispatch({ type: "makeAsked" })
      const made = await ports.make()
      dispatch({ type: "makeEnded", made })
      if (made.kind === "asked") await open()
    },

    async watch(): Promise<void> {
      const ready = readyPreview(state)
      const total = ready?.bytes
      if (ready === null || total === undefined) return
      const now = state.fetch?.id === ready.id ? state.fetch.fetch : undefined
      if (now?.kind === "fetching" || now?.kind === "ready") return
      const { id } = ready
      runs += 1
      const mine = runs
      run = mine
      // In flight before the first wait, so a second Watch finds it fetching.
      dispatch({
        type: "fetchMoved",
        id,
        fetch: { kind: "fetching", done: 0, total },
      })
      // A stopped Watch may still be writing its last part: this one starts
      // after it, so their writes never interleave.
      const bring = (): Promise<void> =>
        bringVideo(
          {
            files: ports.files,
            part: (start, end) => ports.part(id, start, end),
            partBytes: ports.partBytes,
            stopped: () => run !== mine,
            moved: (fetch) => {
              dispatch({ type: "fetchMoved", id, fetch })
            },
          },
          id,
          total
        )
      // The removal of a stopped one's part is in the chain too, so a Watch
      // pressed meanwhile writes only once it has landed.
      const going = last.then(bring).then(async () => {
        if (run === mine) {
          run = 0
        } else if (state.fetch?.id !== id) {
          // A read or a stop let this preview go while it came in, and no
          // later Watch brings it again.
          await ports.files.remove(id)
          // A read's look for a kept copy may have found it ready meanwhile:
          // the copy is gone now, so Watch brings it again.
          if (state.fetch?.id === id && state.fetch.fetch.kind === "ready") {
            dispatch({ type: "fetchForgotten" })
          }
        }
      })
      last = going
      await going
    },

    stop(): void {
      if (state.fetch?.fetch.kind !== "fetching") return
      run = 0
      dispatch({ type: "fetchForgotten" })
    },

    seen(): void {
      dispatch({ type: "saidSeen" })
    },
  }
}
