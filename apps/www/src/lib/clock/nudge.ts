/**
 * Clock's day as the study reminder reads it (CLK10, #3713): the hours ahead
 * planned for practice, whether each one's practice is already done that
 * day, and the hours Clock guesses the owner asleep, today and the next two
 * days. A day's plan is its kept plan, or the whole day's plan: never one
 * remade from now, so an hour let pass doesn't roll forward to the next.
 * Pure over what Clock knows.
 */
import type { Known } from "@/lib/clock/fold"
import { plan } from "@/lib/clock/plan"
import type { ClockPolicy } from "@/lib/clock/policy"
import { sessionsOn } from "@/lib/clock/reckon"
import { instantOf } from "@/lib/clock/time"
import type { Day, Minute, PracticeId } from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"
import type { ClockDay } from "@/lib/study-nudge"

/** How many days the reminder looks ahead: enough for its two-day horizon. */
const DAYS_AHEAD = 3

/** The practices with a session on `day` by `now`: those Clock counts (`sessionsOn`). */
function doneOn(
  day: Day,
  known: Known,
  now: Minute,
  policy: ClockPolicy
): ReadonlySet<PracticeId> {
  const world = { facts: known.facts, happened: known.happened, policy, now }
  const starts = new Set(sessionsOn(day, world))
  const { recorded, checkIns } = known.happened
  return new Set([
    ...recorded.filter((r) => starts.has(r.from)).map((r) => r.practice),
    ...checkIns
      .filter((c) => c.kind === "practice" && starts.has(c.from))
      .flatMap((c) => (c.practice === undefined ? [] : [c.practice])),
  ])
}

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
    const shown = known.planOn(day)?.cells ?? plan(day, known.facts, policy)
    const done = doneOn(day, known, now, policy)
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
        planned.push({
          at: instantOf(m),
          practice: cell.practice,
          done: done.has(cell.practice),
        })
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
