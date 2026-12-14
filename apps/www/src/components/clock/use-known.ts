/**
 * What every Clock screen reads (CLK3, CLK5): the minute now, what Clock
 * knows, folded from the records, the season home last gave, the practice
 * the apps recorded (CLK15) and the alarms every phone read, and the policy
 * it guesses with, the owner's accepted moves applied (CLK11). The season,
 * the sittings and the alarms are asked of home each time a screen opens or
 * the day turns.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import { useMinuteClock } from "@/lib/clock"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import {
  refreshSeason,
  seasonGames,
  subscribeSeason,
} from "@/lib/clock/season-home"
import {
  heardSignals,
  refreshHeardSignals,
  subscribeHeardSignals,
} from "@/lib/clock/signals-home"
import {
  recordedPractice,
  refreshRecorded,
  subscribeRecorded,
} from "@/lib/clock/sittings-home"
import { minuteOf } from "@/lib/clock/time"
import { policyOf } from "@/lib/clock/tune"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

export function useClockKnown(): {
  readonly now: Minute
  readonly known: Known
  /** Every record, oldest first, for what reads them whole (Over time's first plan). */
  readonly records: ReadonlyArray<ClockRecord>
  /** The policy Clock guesses with now: with every move the owner accepted (CLK11). */
  readonly policy: ClockPolicy
} {
  const now = minuteOf(useMinuteClock())
  const records = useSyncExternalStore(subscribeClockRecords, clockRecords)
  const games = useSyncExternalStore(subscribeSeason, seasonGames)
  const recorded = useSyncExternalStore(subscribeRecorded, recordedPractice)
  const alarms = useSyncExternalStore(subscribeHeardSignals, heardSignals)
  const known = useMemo(
    () => fold(records, games, recorded, alarms),
    [records, games, recorded, alarms]
  )
  const policy = useMemo(() => policyOf(known), [known])
  const today = dayOf(now)
  // A newer season shows as changed facts, which offers a re-plan.
  // A new time zone moves where the days Clock reads begin: read again.
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  useEffect(() => {
    void refreshSeason()
    void refreshRecorded()
    void refreshHeardSignals()
  }, [today, zone])
  return { now, known, records, policy }
}
