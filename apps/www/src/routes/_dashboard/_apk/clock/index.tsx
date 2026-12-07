import type { JSX } from "react"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { dayOffsetOf } from "@/lib/clock/reach"
import { ClockToday } from "@/components/clock"

/** The Clock wing's Home (CLK3): today, and the days around it. */
const Clock = (): JSX.Element => {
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

export const Route = createFileRoute("/_dashboard/_apk/clock/")({
  component: Clock,
  validateSearch: (search): { day: number } => ({
    day: dayOffsetOf(search.day),
  }),
})
