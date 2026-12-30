import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { levelOf, levelSearch } from "@/lib/jobs/concerns"
import { JobsToday } from "@/components/jobs/today"

/** What the address says, as words: the screen reads which level they name. */
type AddressSearch = { concern?: string; step?: string; work?: string }

/**
 * Jobs › Today, and the levels under it (JC4): one concern's next steps
 * (`concern`), or one step's jobs (`step`), each left by Back.
 */
const TodayRoute = (): JSX.Element | null => {
  const search: AddressSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <JobsToday
      level={levelOf(levelSearch(search))}
      onToday={() => void navigate({ search: {} })}
    />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/")({
  component: TodayRoute,
  // Every build's route tree carries this, so it imports nothing of Jobs'.
  validateSearch: ({ concern, step, work }): AddressSearch => ({
    ...(typeof concern === "string" ? { concern } : {}),
    ...(typeof step === "string" ? { step } : {}),
    ...(typeof work === "string" ? { work } : {}),
  }),
})
