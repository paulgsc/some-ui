/**
 * A time of a day in five-minute steps (CLK4): the phone's own picker, so a
 * long list scrolls as Android scrolls it. A start may reach back into the
 * evening before (`dayBefore`), and says so.
 */
import type { JSX } from "react"

import { hm } from "@/lib/clock/time"
import type { Day, Minute } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** How far into the evening before a start can reach. */
const DAY_BEFORE_MINUTES = 6 * 60

export const TimeSelect = ({
  id,
  value,
  day,
  upTo,
  dayBefore = false,
  onPick,
}: {
  id: string
  value: Minute
  day: Day
  /** The last time offered. */
  upTo: Minute
  dayBefore?: boolean
  onPick: (m: Minute) => void
}): JSX.Element => {
  const first = day * DAY - (dayBefore ? DAY_BEFORE_MINUTES : 0)
  const times: Array<Minute> = []
  for (let m = first; m <= upTo; m += STEP) times.push(m)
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
            : CLOCK_WORDS.time(hm(m), m < day * DAY)}
        </option>
      ))}
    </select>
  )
}
