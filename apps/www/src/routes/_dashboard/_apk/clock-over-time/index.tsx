import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { ClockOverTime } from "@/components/clock/over-time"

/**
 * The Clock wing's Over time (CLK5). Only the Android app has Clock: its
 * records and the season it asks home for (vite-env.d.ts,
 * VITE_DEVICE_BACKEND), so other builds drop it.
 */
const ClockOverTimeRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <ClockOverTime /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock-over-time/")({
  component: ClockOverTimeRoute,
})
