/**
 * A time of a day in five-minute steps (CLK4): the phone's own picker, so a
 * long list scrolls as Android scrolls it. A start may reach back before the
 * day's midnight (`back`): into the evening before (`EVENING`), or for a
 * shift that started in the afternoon before, further (`SHIFT_BACK`, CLK13);
 * a time before midnight says so. The time it holds is always
 * offered, even off the grid (a gap ending now) or past `upTo` (a shift
 * ending the next morning), so the picker never shows a time it doesn't hold.
 */
import type { JSX } from "react"

import { hm } from "@/lib/clock/time"
import type { Day, Minute } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** How far before midnight a start can reach: the evening before. */
export const EVENING = 6 * 60

/** How far a shift's start can reach: from noon the day before (CLK13). */
export const SHIFT_BACK = 12 * 60

export const TimeSelect = ({
  id,
  value,
  day,
  upTo,
  back = 0,
  onPick,
}: {
  id: string
  value: Minute
  day: Day
  /** The last time offered. */
  upTo: Minute
  /** Minutes before the day's midnight offered too. */
  back?: number
  onPick: (m: Minute) => void
}): JSX.Element => {
  const first = day * DAY - back
  const times: Array<Minute> = []
  for (let m = first; m <= upTo; m += STEP) times.push(m)
  if (!times.includes(value)) {
    times.push(value)
    times.sort((a, b) => a - b)
  }
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onPick(Number(event.currentTarget.value))}
      className="border-border bg-background h-11 w-full rounded-md border px-2 text-base"
    >
      {times.map((m) => (
        <option key={m} value={m}>
          {m === (day + 1) * DAY
            ? "24:00"
            : CLOCK_WORDS.time(hm(m), m < day * DAY, m > (day + 1) * DAY)}
        </option>
      ))}
    </select>
  )
}
