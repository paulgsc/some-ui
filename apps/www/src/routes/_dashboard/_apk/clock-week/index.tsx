import type { JSX } from "react"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { weekOffsetOf } from "@/lib/clock/reach"
import { ClockWeek } from "@/components/clock/week"

/** The Clock wing's Week (CLK5): this week, last week and next. */
const PhoneClockWeek = (): JSX.Element => {
  const { week } = Route.useSearch()
  const navigate = useNavigate({ from: "/clock-week" })
  return (
    <ClockWeek
      offset={week}
      onOffset={(next) =>
        void navigate({ search: { week: next }, replace: true })
      }
      onDay={(day) =>
        void navigate({
          to: "/clock",
          search: { day, sheet: true, fromNow: false, dial: false },
        })
      }
    />
  )
}

/**
 * Only the Android app has Clock: its records and the season it asks home
 * for (vite-env.d.ts, VITE_DEVICE_BACKEND), so other builds drop it.
 */
const ClockWeekRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <PhoneClockWeek /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock-week/")({
  component: ClockWeekRoute,
  validateSearch: (search): { week: number } => ({
    week: weekOffsetOf(search.week),
  }),
})
