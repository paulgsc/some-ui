/**
 * What every Clock screen reads (CLK3, CLK5): the minute now, and what Clock
 * knows, folded from the records and the season home last gave. The season
 * is asked of home each time a screen opens or the day turns.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import { useMinuteClock } from "@/lib/clock"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { clockRecords, subscribeClockRecords } from "@/lib/clock/records"
import {
  refreshSeason,
  seasonGames,
  subscribeSeason,
} from "@/lib/clock/season-home"
import { minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

export function useClockKnown(): {
  readonly now: Minute
  readonly known: Known
} {
  const now = minuteOf(useMinuteClock())
  const records = useSyncExternalStore(subscribeClockRecords, clockRecords)
  const games = useSyncExternalStore(subscribeSeason, seasonGames)
  const known = useMemo(() => fold(records, games), [records, games])
  const today = dayOf(now)
  // A newer season shows as changed facts, which offers a re-plan.
  useEffect(() => {
    void refreshSeason()
  }, [today])
  return { now, known }
}
