/**
 * How Clock's records go home (#3705, CLK2): each record this phone keeps
 * (`@/lib/clock/records`) that home does not hold as it is, oldest first,
 * by `sendWhole` (paulgsc/server `handlers::clock`, `PUT /clock/records/:id`).
 * A record counts as home's once home's answer carries it exactly as sent,
 * remembered under the pairing (`./sent`), so another home is sent all of
 * it again. Home keeps each for good and refuses a different record under an
 * id it holds; a refused record is not offered again this page load. A home
 * that keeps no Clock records yet answers 404, which ends the run with every
 * record waiting. The phone lets go of nothing here. The lane is `./clock`.
 *
 * A `tune` record (CLK11) waits on the phone, unsent and uncounted as
 * waiting, until home keeps the kind (`HOME_KEEPS_TUNES`): it is never offered,
 * so the run neither stops on it nor tries it again.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"

import type { ClockRecord } from "@/lib/clock/record"

import { untakenTold } from "./keyed-send"
import type { WholeLane } from "./leetype-log"
import { emptyLogReport, heldBy, sendWhole, sentOutcome } from "./leetype-log"
import type { Sent } from "./sent"
import { readSent, rememberSent } from "./sent"

/**
 * Whether home keeps Clock's `tune` records. False until paulgsc/server's
 * CLK11 PR (the `tune` kind in `clock_record`) is deployed on home; flip it
 * then, and every tune kept meanwhile goes home on the next run, oldest first
 * with the rest.
 */
export const HOME_KEEPS_TUNES = false

/** Whether `record` goes home now, or waits on the phone for a home that keeps its kind. */
export const goesHome = (
  record: ClockRecord,
  keepsTunes: boolean = HOME_KEEPS_TUNES
): boolean => keepsTunes || record.kind !== "tune"

const untaken = untakenTold("Clock records (send to home)", {
  unkept: "Home keeps no Clock records yet, so they wait on this phone.",
  refused: "Home refused a Clock record.",
})

const CLOCK: WholeLane<ClockRecord> = {
  path: "/clock/records",
  wire: (record) => record,
  key: "record",
  id: (record) => record.id,
  unkept: (id) => untaken(id, 404),
}

/** Whether `sent` says home holds `record` as it is. */
export const heldNow = (sent: Sent): ((record: ClockRecord) => boolean) =>
  heldBy(CLOCK, sent.clock)

/** Ids each pairing's home refused this page load: kept, not offered it again until reload. */
const refusedThisLoad = new Map<string, Set<string>>()

/** The ids `pairing`'s home refused this page load. */
export const refusedUnder = (pairing: string): ReadonlySet<string> =>
  refusedThisLoad.get(pairing) ?? new Set()

/**
 * Sends each record of `kept` home does not hold as it is now, under
 * `pairing`, but those that wait for a home that keeps their kind (`goesHome`).
 */
export async function sendClockRecords(
  send: HomeCall,
  kept: ReadonlyArray<ClockRecord>,
  storage: KeyedStorage | null,
  pairing: string,
  keepsTunes: boolean = HOME_KEEPS_TUNES
): Promise<HomeExchanged> {
  const sent = readSent(storage, pairing)
  const held = heldNow(sent)
  const refused = refusedThisLoad.get(pairing) ?? new Set<string>()
  refusedThisLoad.set(pairing, refused)
  const report = emptyLogReport()
  const holds: Record<string, string> = {}
  try {
    await sendWhole(
      CLOCK,
      kept.filter(
        (r) => goesHome(r, keepsTunes) && !held(r) && !refused.has(r.id)
      ),
      send,
      report,
      (id, fingerprint) => {
        holds[id] = fingerprint
      },
      (id, status) => {
        refused.add(id)
        untaken(id, status)
      }
    )
  } finally {
    rememberSent(storage, sent, { clock: holds })
  }
  return sentOutcome(report)
}
