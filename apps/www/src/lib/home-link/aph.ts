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
 * AR1: as aph's screens open they also read home's record once
 * (`readAphOnOpen`), through the link's `keep`, which goes beside the
 * drain's run: what home holds shows however long the lanes' sends take
 * (a reinstalled phone re-sending everything, #3197).
 */
import { useSyncExternalStore } from "react"
import type { AphStore, AphWhere } from "@some-ui/aph"
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"

import { homeVersion } from "./home-version"
import { homeLink } from "./index"
import type { Lane, LaneCounts } from "./lanes"
import { onHomeVersion } from "./serves-now"
import { answered, askWhileBusy } from "./while-busy"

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

/**
 * Reads home's aph record into the store once (AR1), as aph's screens
 * open; never rejects. Paired and kept on home only: otherwise the store
 * has nothing home holds to show. A screen's read on its own (`onItsOwn`):
 * held while away (AW1), asked again while the link is busy with the
 * person's own run (`askWhileBusy`). How it went is the lane's mark's to
 * say at its next run; a read that found nothing leaves the store as it was.
 */
export function readAphOnOpen({ store, read }: AphKeeping): void {
  if (store.where().kind !== "home") return
  void askWhileBusy(() =>
    answered(
      () => homeLink().keep((send) => read(store, send), { onItsOwn: true }),
      (ended) => ({ kind: "answered" as const, ended })
    )
  )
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
