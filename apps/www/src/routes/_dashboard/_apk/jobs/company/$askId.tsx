import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { CompanyScreen } from "@/components/jobs/company"

/** What one company asks, all of it, known by any one of its asks (JC19). */
const CompanyRoute = (): JSX.Element | null => {
  const { askId } = Route.useParams()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <CompanyScreen key={askId} askId={askId} />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/company/$askId")({
  component: CompanyRoute,
})
