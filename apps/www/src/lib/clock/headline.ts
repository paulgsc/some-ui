/**
 * Clock's headline on the foyer (#3942, CLOCK-RD4): what Clock says is going
 * on now, and the one practice it nudges toward next. Pure, and no second
 * reading of the record:
 *
 * - **The headline is Now's projection** (`nowOf`): what holds now, or
 *   Clock's proposal once nothing does, or the last report when Clock has
 *   nothing to propose, or nothing at all. A guess stays a guess here too
 *   (#3937, rule 1): it is never drawn as reported.
 * - **The nudge is the reminder's day** (`clockDay`, read through
 *   `plannedWithin` as the reminder reads it): today's planned practice
 *   under way and not done, else the next one today not done, else none.
 */
import type { Task } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { CheckIn, Minute, PracticeId } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import type { ClockDay } from "@/lib/study-nudge"
import { plannedWithin } from "@/lib/study-nudge"

/** What the foyer's headline says is going on now. */
export type Headline =
  /** Something holds now: reported in time, recorded by an app, or a fact such as a shift. */
  | {
      readonly k: "doing"
      readonly what: string
      readonly since: Minute
      readonly source: Source
    }
  /** Nothing holds: Clock's proposal, not saved. */
  | { readonly k: "guess"; readonly task: Task }
  /** Nothing holds and Clock has nothing to propose, but something was reported last. */
  | { readonly k: "last"; readonly checkIn: CheckIn }
  /** Nothing reported, and nothing to go on. */
  | { readonly k: "nothing" }

export function headlineOf(read: NowRead): Headline {
  const { holding, proposal, reported } = read
  if (holding !== null)
    return {
      k: "doing",
      what: holding.label,
      since: holding.from,
      source: holding.source,
    }
  if (proposal.basis.k !== "none") return { k: "guess", task: proposal.task }
  if (reported !== null) return { k: "last", checkIn: reported.checkIn }
  return { k: "nothing" }
}

/** The practice Clock nudges toward from the foyer. */
export type Nudge = {
  readonly practice: PracticeId
  /** Its planned hour is under way now. */
  readonly now: boolean
  /** Where its planned hour starts. */
  readonly at: Minute
}

/** A planned hour's length: the foyer nudges through the whole of it. */
const HOUR = 60

/** Today's practice planned now and not done, else the next today not done, else null. */
export function nudgeOf(day: ClockDay, now: Minute): Nudge | null {
  const under = plannedWithin(day, instantOf(now), HOUR)
  if (under !== undefined && !under.done)
    return { practice: under.practice, now: true, at: minuteOf(under.at) }
  const next = day.planned.find((p) => {
    const at = minuteOf(p.at)
    return !p.done && at > now && dayOf(at) === dayOf(now)
  })
  return next === undefined
    ? null
    : { practice: next.practice, now: false, at: minuteOf(next.at) }
}
