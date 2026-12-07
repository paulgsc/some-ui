/**
 * The next nudge to hand the OS, on the phone (CLK10): `nextNudge` over the
 * reminder's input, with Clock's day when the owner uses Clock (any record
 * kept), so its planned hours and guessed sleep shape it; without, as before.
 */
import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockRecords } from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { minuteOf } from "@/lib/clock/time"

import type { NudgeInput } from "./index"
import type { ScheduledNudge } from "./schedule"
import { nextNudge } from "./schedule"

export function planNext(
  input: Omit<NudgeInput, "now" | "pageVisible" | "clock">,
  from: Date
): ScheduledNudge | null {
  const records = clockRecords()
  const clock =
    records.length === 0
      ? null
      : clockDay(fold(records, seasonGames()), minuteOf(from), CLOCK_POLICY)
  return nextNudge({ ...input, clock }, from)
}
