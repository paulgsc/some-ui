/**
 * The app events' lane (CK2, #2381; LA15): what this phone saw happen as it
 * ran (`@/lib/app-events`), drained to home by `./app-events-send` through
 * the one wiring (`./lanes`). The lane has no wing mark: Settings' readout
 * says where the events are kept.
 */
import { useSyncExternalStore } from "react"

import {
  appEventsRevision,
  appEventsWaiting,
  subscribeAppEvents,
} from "@/lib/app-events"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { appEventsGoing, exchangeAppEvents } from "./app-events-send"
import { usePairing } from "./index"
import type { Lane, LaneCounts } from "./lanes"
import type { Pairing } from "./model"
import { refusedAgain } from "./refused-again"
import { heldUnder } from "./sent"

/** The ids of the events kept here that the home of `pairing` didn't take. */
export function appEventsRefused(pairing: Pairing): ReadonlyArray<string> {
  const sent = heldUnder(browserLocalStorage, pairing)
  const going = new Set(appEventsGoing(sent))
  return appEventsWaiting().flatMap((event) =>
    going.has(event) ? [] : [event.id]
  )
}

/**
 * How many of the events kept here wait for the home of `pairing`, and how many it didn't
 * take: one sum for Settings and the phone's report (`./running-counts`).
 */
export function appEventsCounts(pairing: Pairing): {
  readonly refused: number
  readonly waiting: number
  /** When each that waits happened. */
  readonly since: ReadonlyArray<string>
} {
  const refused = new Set(appEventsRefused(pairing))
  const waits = appEventsWaiting().filter(({ id }) => !refused.has(id))
  return {
    refused: refused.size,
    waiting: waits.length,
    since: waits.map(({ at }) => at),
  }
}

export const appEventsLane: Lane = {
  id: "app-events",
  urgency: () => "later",
  exchange: (send, under) =>
    exchangeAppEvents(send, browserLocalStorage, under),
  // Both only grow: an event kept or let go, or one home refused going again
  // under another version of it (RFA1).
  revision: () => appEventsRevision() + refusedAgain.getSnapshot(),
  whole: () => appEventsRevision() + refusedAgain.getSnapshot(),
  subscribe: (listener) => {
    const events = subscribeAppEvents(listener)
    const again = refusedAgain.subscribe(listener)
    return () => {
      events()
      again()
    }
  },
  useCounts: (): LaneCounts => {
    useSyncExternalStore(subscribeAppEvents, appEventsWaiting)
    // Read again when what home refused goes again (RFA1).
    useSyncExternalStore(refusedAgain.subscribe, refusedAgain.getSnapshot)
    // Read again whenever a run ends, which is when home's answers land.
    const { refused, waiting } = appEventsCounts(usePairing())
    return {
      held: {},
      refused: { endings: refused },
      waiting,
      hidden: 0,
      pulled: true,
    }
  },
}
