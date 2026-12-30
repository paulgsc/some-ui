/**
 * Rust Rounds' lane (RR4b, #2347; LA15): `sendRounds` in
 * `@some-ui/rust-rounds`'s `lib/home`, then what Rust Rounds keeps that goes home for
 * good (`./rust-kept`, RR14 #2689), then the sittings that may leave the
 * phone, a few a run (`./sittings-let-go`, LG2), through the one wiring
 * (`./lanes`). What home holds for its screens, the weeks, their time and
 * the rounds, is read beside it (`./rust-reads`, HERD9).
 *
 * Its record moves with each round taken on this phone, never with one taken
 * from home, and with each week sent, paste kept or card-log sitting. A
 * write to the rounds' store asks for a run at once, and so does home saying
 * it serves this build when that lets a week sent by points go (RR24, C681);
 * otherwise a week sent or a paste kept goes at the lane's next run (the app
 * coming to the front, or a pull). The work tracker keeping a start or a
 * close asks for a run at once too (RR26, `./rust-spans`), and so does an
 * ask of the routine kept (RR34, C2563): `onKeptAtOnce`.
 * The lane has no wing mark: Settings' readout says where the rounds are
 * kept.
 */
import { useSyncExternalStore } from "react"
import type { HomeExchanged } from "@some-ui/core-utils"
import { fingerprintOf, fnv1a, inSteps } from "@some-ui/core-utils"
import { keptGoing, roundsCounts, roundsTaken } from "@some-ui/rust-rounds"

import { onKeptAtOnce, phoneRounds } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { pairing, usePairing } from "./index"
import type { LaneKindCounts, LaneOf } from "./lanes"
import { refusedAgain } from "./refused-again"
import {
  exchangeRustRoundsLane,
  keptCounts,
  settleRustWeeks,
} from "./rust-kept"
import { spansCounts, spansRevision } from "./rust-spans"
import { heldUnder } from "./sent"
import { onServes, servesNow } from "./serves-now"
import {
  leaveSittings,
  sittingsLeaving,
  watchSittings,
} from "./sittings-let-go"
import { offersMade } from "./sittings-offer"
import { toldMoves, weeksLate } from "./week-late"

/** The counts as one value, so an unchanged record reads as the same snapshot. */
function countsKey(): string {
  const { onHome, refused, waiting } = roundsCounts(phoneRounds().held())
  return `${onHome}/${refused}/${waiting}`
}

export const rustRoundsLane: LaneOf<"rust-rounds"> = {
  id: "rust-rounds",
  urgency: () => "awaited",
  exchange: (send, { pairing: under }) =>
    // What home lacks first, so the backlog that may leave waits for it.
    inSteps([
      (): Promise<HomeExchanged> => exchangeRustRoundsLane(send, under),
      (): Promise<HomeExchanged> => leaveSittings(send, under),
      (): Promise<HomeExchanged> =>
        settleRustWeeks(send, browserLocalStorage, under),
    ]),
  revision: () =>
    fnv1a(
      [
        roundsTaken(phoneRounds().held()),
        ...keptGoing(
          browserLocalStorage,
          Date.now(),
          servesNow() === "fits"
        ).map((item) => `${item.kind}/${item.id}@${fingerprintOf(item.wire)}`),
        spansRevision(),
        // A start or a close waits for home to serve this build (RR26).
        `serves@${String(
          spansCounts(browserLocalStorage, pairing()).waiting > 0 &&
            servesNow() === "fits"
        )}`,
        // One home has lost goes again though nothing in it changed (LG2).
        `offers@${String(offersMade())}`,
        // More may leave, asked for a few in each run.
        `leaving@${sittingsLeaving.now()}`,
      ].join("|")
    ),
  // A week sent by points waits for home to serve this build (RR24, C681).
  subscribe: (listener) => {
    const rounds = phoneRounds().subscribe(listener)
    const serves = onServes(listener)
    // The tracker keeping a start or a close (RR26), or an ask of the
    // routine kept (C2563), asks for a run at once.
    const keptNow = onKeptAtOnce(listener)
    const leaving = sittingsLeaving.subscribe(listener)
    const sittings = watchSittings()
    // A span home refused goes again under another version of it (RFA1).
    const again = refusedAgain.subscribe(listener)
    return () => {
      rounds()
      serves()
      keptNow()
      leaving()
      sittings()
      again()
    }
  },
  useCounts: (): LaneKindCounts<"rust-rounds"> => {
    const key = useSyncExternalStore(phoneRounds().subscribe, countsKey)
    // Read again whenever a run ends, which is when home's answers land.
    const under = usePairing()
    const [onHome = 0, refused = 0, waiting = 0] = key.split("/").map(Number)
    // One home is too old for yet waits all the same (WOR1).
    const kept = keptCounts(
      keptGoing(browserLocalStorage, Date.now(), true),
      heldUnder(browserLocalStorage, under)
    )
    const spans = spansCounts(browserLocalStorage, under)
    // Read again once the person is told of one.
    useSyncExternalStore(toldMoves.subscribe, toldMoves.getSnapshot)
    const late = weeksLate("rustWeeks", browserLocalStorage, under).length
    return {
      held: {
        rounds: onHome,
        ...kept.held,
        workSpans: spans.held,
      },
      refused: { rounds: refused, rustWeeks: late, workSpans: spans.refused },
      waiting: {
        rustRounds: waiting,
        rustWeekSends: kept.waiting.rustWeeks,
        rustPastes: kept.waiting.rustPastes,
        roundLog: kept.waiting.roundLog,
        prompts: kept.waiting.prompts,
        workSpans: spans.waiting,
      },
      hidden: 0,
      pulled: true,
    }
  },
}
