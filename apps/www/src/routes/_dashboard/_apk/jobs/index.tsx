import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import type { LevelSearch } from "@/lib/jobs/concerns"
import { levelOf, levelSearch } from "@/lib/jobs/concerns"
import { JobsToday } from "@/components/jobs/today"

/**
 * Jobs › Today, and the levels under it (JC4): one concern's next steps
 * (`concern`), or one step's jobs (`step`), each left by Back.
 */
const TodayRoute = (): JSX.Element | null => {
  const search: LevelSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <JobsToday
      level={levelOf(search)}
      onToday={() => void navigate({ search: {} })}
    />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/")({
  component: TodayRoute,
  validateSearch: levelSearch,
})
