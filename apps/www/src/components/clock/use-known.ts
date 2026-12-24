/**
 * What every Clock screen reads (CLK3, CLK5): the minute now, what Clock
 * knows, folded from the records, the season home last gave, the practice
 * the apps recorded (CLK15) and the alarms every phone read, and the policy
 * it guesses with, the owner's accepted moves applied (CLK11). The season,
 * the sittings and every phone's records (TP1) are asked of home each time a
 * screen opens, the day turns or the app comes back to the front, and the
 * records again when another phone sends home one (`home-link/moved`).
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import { useMinuteClock } from "@/lib/clock"
import type { Known } from "@/lib/clock/fold"
import { fold, withHome } from "@/lib/clock/fold"
import {
  homeRecords,
  refreshHomeRecords,
  subscribeHomeRecords,
} from "@/lib/clock/home-records"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import {
  refreshSeason,
  seasonGames,
  subscribeSeason,
} from "@/lib/clock/season-home"
import {
  recordedPractice,
  refreshRecorded,
  subscribeRecorded,
} from "@/lib/clock/sittings-home"
import { minuteOf } from "@/lib/clock/time"
import { policyOf } from "@/lib/clock/tune"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { whileWatched } from "@/lib/home-link/moved"
import { onFront } from "@/lib/home-link/visibility"

export function useClockKnown(): {
  readonly now: Minute
  readonly known: Known
  /** Every record, this phone's and home's it lacks, for what reads them whole (Over time's first plan). */
  readonly records: ReadonlyArray<ClockRecord>
  /** The policy Clock guesses with now: with every move the owner accepted (CLK11). */
  readonly policy: ClockPolicy
} {
  const now = minuteOf(useMinuteClock())
  const records = useSyncExternalStore(subscribeClockRecords, clockRecords)
  const games = useSyncExternalStore(subscribeSeason, seasonGames)
  const recorded = useSyncExternalStore(subscribeRecorded, recordedPractice)
  const fromHome = useSyncExternalStore(subscribeHomeRecords, homeRecords)
  // Every record Clock knows, home's another phone sent among them (TP1).
  const all = useMemo(() => withHome(records, fromHome), [records, fromHome])
  // This phone's and home's apart: a correction is resolved by its origin.
  const known = useMemo(
    () => fold(records, games, recorded, fromHome),
    [records, games, recorded, fromHome]
  )
  const policy = useMemo(() => policyOf(known), [known])
  const today = dayOf(now)
  // A newer season shows as changed facts, which offers a re-plan.
  // A new time zone moves where the days Clock reads begin: read again.
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  useEffect(() => {
    const refresh = (): void => {
      void refreshSeason()
      void refreshRecorded()
    }
    refresh()
    const stop = onFront(refresh)
    // Another phone may have told home something while this one was away, or tells it now.
    const unwatch = whileWatched("clock", refreshHomeRecords)
    return (): void => {
      stop()
      unwatch()
    }
  }, [today, zone])
  return { now, known, records: all, policy }
}
