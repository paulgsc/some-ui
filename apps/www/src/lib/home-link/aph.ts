/**
 * aph's lane (LA15, docs/learner-data-authority.md): what this phone holds
 * that home has not confirmed, sent by aph's exchange through the one wiring
 * (`./lanes`). A paired phone keeps aph on home: the first run moves the
 * record there (`keepOnHome`), and from then on the phone holds only the
 * settings and what home has not confirmed. Its record moves with each edit
 * on this phone, and as what another version of home refused goes again
 * (RFA1), which it does while aph is open.
 *
 * `@some-ui/aph` is the phone's alone, so only aph's screens import it
 * (packages/some-vite-config/AUDIENCES.md): they hand its store and its
 * exchange in (`AphKeeping`), and this module names its types alone. The
 * lane is handed to the app shell while aph's screens are mounted
 * (`useHandLane`), so aph drains while it is open.
 *
 * AR1: while aph's screens are open they also read home's record
 * (`watchAphScreens`), beside the queue (`./beside`, HERD9): what home holds
 * shows however long the lanes' sends take, from when aph is kept on home,
 * which its lane's first run does in its turn (a reinstalled phone, #3197).
 */
import { useSyncExternalStore } from "react"
import type { AphStore, AphWhere } from "@some-ui/aph"
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"

import { APH_PULL } from "./aph-words"
import type { Beside } from "./beside"
import { createBeside } from "./beside"
import { pullsBeside } from "./beside-pull"
import { homeVersion } from "./home-version"
import type { Lane, LaneCounts } from "./lanes"
import { onHomeVersion } from "./serves-now"

/** aph's store, its exchange with home over it, and its read of home's record. */
export type AphKeeping = {
  store: AphStore
  exchange: (
    store: AphStore,
    send: HomeCall,
    stands: () => boolean
  ) => Promise<HomeExchanged>
  read: (store: AphStore, send: HomeCall) => Promise<HomeExchanged>
}

let reads: Beside | null = null

/** The read of home's aph record, over the first `aph` handed in, as the lane's is. */
function aphRead({ store, read }: AphKeeping): Beside {
  reads ??= createBeside(() => [
    (send: HomeCall): Promise<HomeExchanged> => read(store, send),
  ])
  return reads
}

/**
 * Reads home's aph record into the store while aph's screens show it, and at
 * every pull (AR1, HERD9), from when aph is kept on home: until then this
 * phone's own record is what shows, and there is nothing to lay it over. Returns the stop. One that found nothing leaves
 * the store, and the lane's mark, as they were.
 */
export function watchAphScreens(aph: AphKeeping): () => void {
  const read = aphRead(aph)
  let stops: ReadonlyArray<() => void> = []
  const start = (): void => {
    if (stops.length > 0 || aph.store.where().kind !== "home") return
    stops = [read.watch(), pullsBeside([[APH_PULL, read]])]
  }
  const moved = aph.store.subscribe(start)
  start()
  return () => {
    moved()
    for (const stop of stops) stop()
  }
}

function editsOf(where: AphWhere): number {
  return where.kind === "home" ? where.edits : -1
}

let lane: Lane | null = null
let phoneStore: AphStore | null = null

/**
 * Of aph's `entries`, kept as `where` says: how many changes wait for home,
 * and how many it didn't take. One sum for the lane's mark and the phone's
 * report (`./running-counts`), each change in one of the two (WOR1).
 */
function countsOf(
  where: AphWhere,
  { entries }: ReturnType<AphStore["get"]>
): { readonly refused: number; readonly waiting: number } {
  return where.kind === "home"
    ? {
        refused: where.refused.length,
        // The store counts a refused change among the unsent.
        waiting: where.unsent - where.refused.length,
      }
    : // On the phone, every entry waits for the first run.
      { refused: 0, waiting: entries.length }
}

/** `countsOf` this phone's aph; null until its screens have opened (`aphLane`). */
export const aphOnPhone = (): ReturnType<typeof countsOf> | null =>
  phoneStore === null ? null : countsOf(phoneStore.where(), phoneStore.get())

/** aph's lane, over the first `aph` handed in. */
export function aphLane(aph: AphKeeping): Lane {
  phoneStore ??= aph.store
  lane ??= declared(aph)
  return lane
}

function declared({ store, ...aph }: AphKeeping): Lane {
  return {
    id: "aph",
    urgency: () => "awaited",
    exchange: (send, { stands }) =>
      store.where().kind === "home" || store.keepOnHome()
        ? aph.exchange(store, send, stands)
        : Promise.resolve({
            kind: "failed",
            why: "this phone couldn't move aph's record",
          }),
    revision: () => editsOf(store.where()),
    whole: () => editsOf(store.where()),
    subscribe: (listener) => {
      const stop = store.subscribe(listener)
      // What another version of home refused goes again (RFA1).
      const version = homeVersion()
      if (version !== null) store.homeIs(version)
      // A listener of its own, so another watch leaving takes only its own.
      const heard = onHomeVersion((now) => {
        store.homeIs(now)
      })
      return () => {
        stop()
        heard()
      }
    },
    useCounts: (): LaneCounts => {
      const where = useSyncExternalStore(store.subscribe, store.where)
      const kept = useSyncExternalStore(store.subscribe, store.get)
      const { waiting, refused } = countsOf(where, kept)
      const home = where.kind === "home" ? where : null
      return {
        held: {},
        refused: { aph: refused },
        waiting,
        hidden: home?.hidden ?? 0,
        pulled: home?.pulled ?? true,
      }
    },
  }
}
