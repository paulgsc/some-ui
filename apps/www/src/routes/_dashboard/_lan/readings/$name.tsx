import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { ReadingPage } from "@/components/readings/page"

/** Home's web app alone, as the list (`./index`). */
const ReadingRoute = (): JSX.Element | null => {
  const { name } = Route.useParams()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? null : (
    <ReadingPage name={name} />
  )
}

export const Route = createFileRoute("/_dashboard/_lan/readings/$name")({
  component: ReadingRoute,
})
