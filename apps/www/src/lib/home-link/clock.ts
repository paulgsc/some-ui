/**
 * Clock's lane (#3705, CLK2; LA15): the records this phone keeps
 * (`@/lib/clock/records`), sent home by `./clock-send` through the one
 * wiring (`./lanes`). The lane has no wing mark: Settings' readout says where
 * the records are kept.
 */
import { useSyncExternalStore } from "react"

import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { heldNow, refusedUnder, sendClockRecords } from "./clock-send"
import { usePairing } from "./index"
import type { Lane, LaneCounts } from "./lanes"
import type { Pairing } from "./model"
import { heldUnder } from "./sent"

/** Of `all`, how many the home of `pairing` holds, didn't take, and lacks. */
export function clockCounts(
  all: ReadonlyArray<ClockRecord>,
  pairing: Pairing
): {
  readonly held: number
  readonly refused: number
  readonly waiting: number
  /** When each that waits was said. */
  readonly since: ReadonlyArray<string>
} {
  const sent = heldUnder(browserLocalStorage, pairing)
  const isHeld = sent === null ? (): boolean => false : heldNow(sent)
  const refusedIds =
    pairing.kind === "paired" ? refusedUnder(pairing.id) : new Set<string>()
  const held = all.filter(isHeld).length
  const rest = all.filter((r) => !isHeld(r))
  const waits = rest.filter(({ id }) => !refusedIds.has(id))
  return {
    held,
    refused: rest.length - waits.length,
    waiting: waits.length,
    since: waits.map(({ recordedAt }) => recordedAt),
  }
}

export const clockLane: Lane = {
  id: "clock",
  urgency: () => "awaited",
  exchange: (send, { pairing }) =>
    sendClockRecords(send, clockRecords(), browserLocalStorage, pairing),
  // Append-only: the count moves exactly when a record is added.
  revision: () => clockRecords().length,
  whole: () => clockRecords().length,
  subscribe: subscribeClockRecords,
  useCounts: (): LaneCounts => {
    const all = useSyncExternalStore(subscribeClockRecords, clockRecords)
    // Read again whenever a run ends, which is when home's answers land.
    const pairing = usePairing()
    const { held, refused, waiting } = clockCounts(all, pairing)
    return {
      held: { clock: held },
      refused: { clock: refused },
      waiting,
      hidden: 0,
      pulled: true,
    }
  },
}
