/**
 * Clock's lane (#3705, CLK2; LA15): the records this phone keeps
 * (`@/lib/clock/records`), sent home by `./clock-send` through the one
 * wiring (`./lanes`). The lane has no wing mark: Settings' readout says where
 * the records are kept.
 */
import { useSyncExternalStore } from "react"

import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { heldNow, sendClockRecords } from "./clock-send"
import { usePairing } from "./index"
import type { Lane, LaneCounts } from "./lanes"
import type { Sent } from "./sent"
import { sentUnder } from "./sent"

/** How many records home holds as they are now, and how many wait. */
function counts(sent: Sent | null): { held: number; waiting: number } {
  const all = clockRecords()
  const held =
    sent === null ? 0 : all.filter((record) => heldNow(sent, record)).length
  return { held, waiting: all.length - held }
}

export const clockLane: Lane = {
  id: "clock",
  exchange: (send, { pairing }) =>
    sendClockRecords(send, clockRecords(), browserLocalStorage, pairing),
  // Append-only: the count moves exactly when a record is added.
  revision: () => clockRecords().length,
  subscribe: subscribeClockRecords,
  useCounts: (): LaneCounts => {
    useSyncExternalStore(subscribeClockRecords, clockRecords)
    // Read again whenever a run ends, which is when home's answers land.
    const { held, waiting } = counts(
      sentUnder(browserLocalStorage, usePairing())
    )
    return {
      held: { clock: held },
      refused: {},
      waiting,
      hidden: 0,
      pulled: true,
    }
  },
}
