import type { JSX } from "react"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { dayOffsetOf } from "@/lib/clock/reach"
import { ClockTimesheet } from "@/components/clock"
import { ClockNow } from "@/components/clock/now"

/**
 * The Clock wing's Home: the Now face (#3845), and behind it the Timesheet
 * (CLK3), today first and the days around it.
 */
const PhoneClock = (): JSX.Element => {
  const { day, sheet } = Route.useSearch()
  const navigate = useNavigate({ from: "/clock" })
  const show = (to: { day: number; sheet: boolean }, replace = false): void =>
    void navigate({ search: to, replace })
  return sheet ? (
    <ClockTimesheet
      offset={day}
      onOffset={(next) => show({ day: next, sheet: true }, true)}
      // Back to Now replaces the Timesheet, so back from Now leaves Clock.
      onNow={() => show({ day: 0, sheet: false }, true)}
    />
  ) : (
    <ClockNow
      onTimesheet={() => show({ day: 0, sheet: true })}
      onLearned={() => void navigate({ to: "/clock-facts" })}
    />
  )
}

/**
 * Only the Android app has Clock: its records and the season it asks home
 * for (vite-env.d.ts, VITE_DEVICE_BACKEND), so other builds drop it.
 */
const Clock = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <PhoneClock /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock/")({
  component: Clock,
  validateSearch: (search): { day: number; sheet: boolean } => ({
    day: dayOffsetOf(search.day),
    sheet: search.sheet === true || search.sheet === "true",
  }),
})
