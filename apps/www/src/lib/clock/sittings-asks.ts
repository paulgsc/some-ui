/**
 * What Clock asks home for its sittings (CLK15): the `left`s of every
 * affordance `CLOCK_POLICY.sources` names, over the days Clock shows. Pure.
 *
 * - **The days.** Over time shows the `WEEKS_SHOWN` weeks up to this one,
 *   and Week reaches one back, inside them; Today is the newest. So the read
 *   runs from the Monday `WEEKS_SHOWN - 1` weeks back through now, and starts
 *   the day before it (`readFrom`), so a sitting across that Monday's
 *   midnight is read whole and not cut to its part after it.
 * - **Windows of four weeks.** Home reads at most 35 days at once. A window
 *   is four of Clock's weeks on the wall: 28 days (the first, with its day
 *   before, 29), so a window never passes 35 days even across a change of
 *   the clocks, and eight weeks are two windows. Each ends a millisecond before the next
 *   begins, since home takes both ends as included.
 * - **Sixteen affordances at once.** Home takes at most 16 per read; more
 *   are asked in groups of 16 over the same window.
 * - **Narrower on `partial`.** An answer that says more matched than one read
 *   answers is asked again as two halves of its window, down to an hour
 *   (`halves`); an hour still partial is kept as home gave it and said
 *   (`sittings-home`).
 *
 * Promise CLS3: held by `__tests__/sittings-asks.test.ts` and
 * `__tests__/sittings-home.test.ts`.
 */
import { WEEKS_SHOWN } from "@/lib/clock/over-time"
import type { ClockPolicy } from "@/lib/clock/policy"
import { instantOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"
import type { LeftsAsk } from "@/lib/home-link/app-event-lefts"

/** Clock's days in one read: four weeks, under home's 35 days across a change of the clocks. */
const WINDOW_DAYS = 28
/** The most affordances home takes in one read. */
export const ASKED_MAX = 16
/** A window this short still partial is not halved again. */
const FLOOR_MS = 3_600_000

/** A window of `at`, both ends included, in ms. */
export type Window = { readonly fromMs: number; readonly toMs: number }

type Affordance = LeftsAsk["affordances"][number]

/** The first day Clock reads sittings for, with `today` the newest. */
export const firstDayRead = (today: Day): Day =>
  weekStart(today, -(WEEKS_SHOWN - 1))

/** The day the read starts: the day before `firstDayRead`, for a sitting across its midnight. */
export const readFrom = (today: Day): Day => firstDayRead(today) - 1

/** The windows from `readFrom(today)` through `nowMs`, oldest first. */
export function windowsOf(today: Day, nowMs: number): ReadonlyArray<Window> {
  const out: Array<Window> = []
  for (let day = firstDayRead(today); ; day += WINDOW_DAYS) {
    const start = day === firstDayRead(today) ? readFrom(today) : day
    const fromMs = instantOf(start * DAY).getTime()
    if (fromMs > nowMs) break
    const nextMs = instantOf((day + WINDOW_DAYS) * DAY).getTime()
    out.push({ fromMs, toMs: Math.min(nowMs, nextMs - 1) })
  }
  return out
}

/** Every affordance `policy.sources` names, once each, in groups home takes at once. */
export function affordanceGroups(
  policy: ClockPolicy
): ReadonlyArray<ReadonlyArray<Affordance>> {
  const seen = new Map<string, Affordance>()
  for (const sources of Object.values(policy.sources))
    for (const s of sources)
      seen.set(`${s.pipeline}.${s.affordance}.${s.surface}`, s)
  const all = [...seen.values()]
  const groups: Array<ReadonlyArray<Affordance>> = []
  for (let i = 0; i < all.length; i += ASKED_MAX)
    groups.push(all.slice(i, i + ASKED_MAX))
  return groups
}

/** The read of `window` for `affordances`, as home takes it. */
export const leftsAsk = (
  window: Window,
  affordances: ReadonlyArray<Affordance>
): LeftsAsk => ({
  from: new Date(window.fromMs).toISOString(),
  to: new Date(window.toMs).toISOString(),
  affordances,
})

/** `window` as two halves that meet without overlapping, or null once it is an hour or shorter. */
export function halves(window: Window): readonly [Window, Window] | null {
  if (window.toMs - window.fromMs <= FLOOR_MS) return null
  const mid = Math.floor((window.fromMs + window.toMs) / 2)
  return [
    { fromMs: window.fromMs, toMs: mid },
    { fromMs: mid + 1, toMs: window.toMs },
  ]
}
