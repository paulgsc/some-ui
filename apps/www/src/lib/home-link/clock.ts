/**
 * Clock's lane (#3705, CLK2; LA15): the records this phone keeps
 * (`@/lib/clock/records`), sent home by `./clock-send` through the one
 * wiring (`./lanes`). The lane has no wing mark: Settings' readout says where
 * the records are kept.
 */
import { useSyncExternalStore } from "react"

import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { goesHome, heldNow, refusedUnder, sendClockRecords } from "./clock-send"
import { usePairing } from "./index"
import type { Lane, LaneCounts } from "./lanes"
import { sentUnder } from "./sent"

export const clockLane: Lane = {
  id: "clock",
  exchange: (send, { pairing }) =>
    sendClockRecords(send, clockRecords(), browserLocalStorage, pairing),
  // Append-only: the count moves exactly when a record is added.
  revision: () => clockRecords().length,
  subscribe: subscribeClockRecords,
  useCounts: (): LaneCounts => {
    // A record that waits for a home keeping its kind (a tune, CLK11) is not
    // counted as waiting to go: no run would send it.
    const all = useSyncExternalStore(
      subscribeClockRecords,
      clockRecords
    ).filter((r) => goesHome(r))
    // Read again whenever a run ends, which is when home's answers land.
    const pairing = usePairing()
    const sent = sentUnder(browserLocalStorage, pairing)
    const isHeld = sent === null ? (): boolean => false : heldNow(sent)
    const refusedIds =
      pairing.kind === "paired" ? refusedUnder(pairing.id) : new Set<string>()
    const held = all.filter(isHeld).length
    const refused = all.filter((r) => !isHeld(r) && refusedIds.has(r.id)).length
    return {
      held: { clock: held },
      refused: { clock: refused },
      waiting: all.length - held - refused,
      hidden: 0,
      pulled: true,
    }
  },
}
