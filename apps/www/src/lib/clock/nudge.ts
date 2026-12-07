/**
 * Clock's day as the study reminder reads it (CLK10, #3713): the hours ahead
 * planned for practice and the hours Clock guesses the owner asleep, today and
 * the next two days, each day as Clock shows it (today's kept plan, or the
 * one it would make). Pure over what Clock knows; `clockDayNow` reads it.
 */
import { dayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import type { ClockPolicy } from "@/lib/clock/policy"
import { instantOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"
import type { ClockDay } from "@/lib/study-nudge"

/** How many days the reminder looks ahead: enough for its two-day horizon. */
const DAYS_AHEAD = 3

/** The day ahead of `now` as the reminder reads it. */
export function clockDay(
  known: Known,
  now: Minute,
  policy: ClockPolicy
): ClockDay {
  const planned: Array<ClockDay["planned"][number]> = []
  const asleep: Array<ClockDay["asleep"][number]> = []
  const today = dayOf(now)
  for (let day = today; day < today + DAYS_AHEAD; day++) {
    const shown = dayView(day, known, now, policy).shown
    if (shown === null) continue
    let sleepFrom: Minute | null = null
    for (let i = 0; i < shown.length; i++) {
      const cell = shown[i] ?? null
      const before = i === 0 ? null : (shown[i - 1] ?? null)
      const m = day * DAY + i * STEP
      if (
        cell?.k === "planned" &&
        (before?.k !== "planned" ||
          before.practice !== cell.practice ||
          m % 60 === 0)
      )
        planned.push({ at: instantOf(m), practice: cell.practice })
      const sleeping = cell?.k === "guess" && cell.kind === "sleep"
      if (sleeping && sleepFrom === null) sleepFrom = m
      if (!sleeping && sleepFrom !== null) {
        asleep.push({ from: instantOf(sleepFrom), until: instantOf(m) })
        sleepFrom = null
      }
    }
    if (sleepFrom !== null)
      asleep.push({
        from: instantOf(sleepFrom),
        until: instantOf((day + 1) * DAY),
      })
  }
  return { planned, asleep }
}
