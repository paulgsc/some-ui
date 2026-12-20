/**
 * The next nudge to hand the OS, on the phone (CLK10): `nextNudge` over the
 * reminder's input, with Clock's day when the owner uses Clock (any record
 * kept), so its planned hours and guessed sleep shape it; without, as before.
 * Its day counts what home recorded as Clock's screens do (`recordedPractice`),
 * so a practice already done there is not asked for again.
 */
import { fold, withHome } from "@/lib/clock/fold"
import { homeRecords } from "@/lib/clock/home-records"
import { clockDay } from "@/lib/clock/nudge"
import { clockRecords } from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { recordedPractice } from "@/lib/clock/sittings-home"
import { minuteOf } from "@/lib/clock/time"
import { policyOf } from "@/lib/clock/tune"

import type { ClockDay, NudgeInput } from "./index"
import type { ScheduledNudge } from "./schedule"
import { nextNudge } from "./schedule"

/**
 * Clock's day from `at`, once the owner keeps anything in Clock, on this
 * phone or another that told home (TP1); null before.
 */
export function readClockDay(at: Date): ClockDay | null {
  const own = clockRecords()
  const fromHome = homeRecords()
  if (withHome(own, fromHome).length === 0) return null
  // With the owner's accepted moves (CLK11): a day ahead is planned as Clock guesses now.
  const known = fold(own, seasonGames(), recordedPractice(), fromHome)
  return clockDay(known, minuteOf(at), policyOf(known))
}

export const planNext = (
  input: Omit<NudgeInput, "now" | "pageVisible" | "clock">,
  from: Date
): ScheduledNudge | null =>
  nextNudge({ ...input, clock: readClockDay(from) }, from)
