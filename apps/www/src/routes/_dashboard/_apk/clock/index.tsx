import type { JSX } from "react"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { dayOffsetOf } from "@/lib/clock/reach"
import { ClockToday } from "@/components/clock"

/** The Clock wing's Home (CLK3): today, and the days around it. */
const PhoneClock = (): JSX.Element => {
  const { day } = Route.useSearch()
  const navigate = useNavigate({ from: "/clock" })
  return (
    <ClockToday
      offset={day}
      onOffset={(next) =>
        void navigate({ search: { day: next }, replace: true })
      }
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
  validateSearch: (search): { day: number } => ({
    day: dayOffsetOf(search.day),
  }),
})
