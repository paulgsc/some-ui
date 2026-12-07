/**
 * The next nudge to hand the OS, on the phone (CLK10): `nextNudge` over the
 * reminder's input, with Clock's day when the owner uses Clock (any record
 * kept), so its planned hours and guessed sleep shape it; without, as before.
 * Its day counts what home recorded as Clock's screens do (`recordedPractice`),
 * so a practice already done there is not asked for again.
 */
import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockRecords } from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { recordedPractice } from "@/lib/clock/sittings-home"
import { minuteOf } from "@/lib/clock/time"

import type { ClockDay, NudgeInput } from "./index"
import type { ScheduledNudge } from "./schedule"
import { nextNudge } from "./schedule"

/** Clock's day from `at`, once the owner keeps anything in Clock; null before. */
export function readClockDay(at: Date): ClockDay | null {
  const records = clockRecords()
  return records.length === 0
    ? null
    : clockDay(
        fold(records, seasonGames(), recordedPractice()),
        minuteOf(at),
        CLOCK_POLICY
      )
}

export const planNext = (
  input: Omit<NudgeInput, "now" | "pageVisible" | "clock">,
  from: Date
): ScheduledNudge | null =>
  nextNudge({ ...input, clock: readClockDay(from) }, from)
