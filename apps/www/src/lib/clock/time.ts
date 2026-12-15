/**
 * Clock's time on the wall (#3706, CLK3; C1754): a `Minute` is a whole
 * minute of local wall-clock time since midnight on Monday 1 January 2024,
 * so a day is always 1440 minutes and day 0 is a Monday. "19:00" is 19:00 on
 * the phone's clock, whatever the offset that day. What the wall clock does,
 * this does: the hour skipped when the clocks go forward has no minutes, and
 * the hour repeated when they go back is the same minutes twice. Pure: the
 * caller passes the moment.
 */
import { timeOfDay } from "@some-ui/core-utils"

import type { Day, Minute } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

/** Clock's day 0, as a calendar date: a Monday. */
const EPOCH_UTC = Date.UTC(2024, 0, 1)
const DAY_MS = 86_400_000

/** The minute a wall clock kept in UTC shows at `at`, as a capture's emulator keeps it. */
export function utcMinuteOf(at: Date): Minute {
  return Math.floor((at.getTime() - EPOCH_UTC) / 60_000)
}

/** The instant a wall clock kept in UTC shows minute `m`, as ISO text. */
export function utcInstantOf(m: Minute): string {
  return new Date(EPOCH_UTC + m * 60_000).toISOString()
}

/** The minute `at` falls in, on this phone's wall clock. */
export function minuteOf(at: Date): Minute {
  const day = Math.round(
    (Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) - EPOCH_UTC) /
      DAY_MS
  )
  return day * DAY + at.getHours() * 60 + at.getMinutes()
}

/** The local date of `day`, at its midnight. */
export function dateOf(day: Day): Date {
  const utc = new Date(EPOCH_UTC + day * DAY_MS)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}

/** `day` as an ISO date, `YYYY-MM-DD`: what a day said for Clock is about (CLK9). */
export function isoDateOf(day: Day): string {
  return new Date(EPOCH_UTC + day * DAY_MS).toISOString().slice(0, 10)
}

/** The instant the wall clock shows `m` on this phone (the earlier, in an hour the clocks repeat). */
export function instantOf(m: Minute): Date {
  const at = dateOf(dayOf(m))
  const within = m - dayOf(m) * DAY
  at.setHours(Math.floor(within / 60), within % 60, 0, 0)
  return at
}

/**
 * `m` as the phone shows a time of day: `8:30 PM` (C2170). Display only;
 * a record keeps the `Minute`, never this string.
 */
export function timeOf(m: Minute): string {
  return timeOfDay(m)
}
