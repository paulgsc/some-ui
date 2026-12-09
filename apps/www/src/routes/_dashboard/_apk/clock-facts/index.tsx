import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { ClockFacts } from "@/components/clock/facts"

/**
 * The Clock wing's Facts (CLK5). Only the Android app has Clock: its records
 * and the season it asks home for (vite-env.d.ts, VITE_DEVICE_BACKEND), so
 * other builds drop it.
 */
const ClockFactsRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <ClockFacts /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock-facts/")({
  component: ClockFactsRoute,
})
