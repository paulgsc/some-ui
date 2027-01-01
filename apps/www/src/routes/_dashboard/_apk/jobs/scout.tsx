import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { isListedAt } from "@/lib/jobs/suggested"
import { JobsScout } from "@/components/jobs/scout"
import { SuggestedList } from "@/components/jobs/suggested"

/** What the address says, as words: the screen reads what they name. */
type AddressSearch = { suggested?: string; paste?: string }

/**
 * Jobs › Scout, and under it the jobs boards suggested that stand one way
 * (`suggested`), or the form for one's posting (`paste`).
 */
const ScoutRoute = (): JSX.Element | null => {
  const { suggested, paste }: AddressSearch = Route.useSearch()
  if (import.meta.env.VITE_DEVICE_BACKEND !== "true") return null
  return isListedAt(suggested) ? (
    <SuggestedList at={suggested} />
  ) : (
    <JobsScout paste={paste} />
  )
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/scout")({
  component: ScoutRoute,
  // Every build's route tree carries this, so it imports nothing of Jobs'.
  validateSearch: ({ suggested, paste }): AddressSearch => ({
    ...(typeof suggested === "string" ? { suggested } : {}),
    ...(typeof paste === "string" ? { paste } : {}),
  }),
})
