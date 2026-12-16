import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { ClockModes } from "@/components/clock/modes-editor"

/**
 * The Clock wing's settings: the owner's tree of modes (#3965). Only the
 * Android app has Clock: its records are the phone's (vite-env.d.ts,
 * VITE_DEVICE_BACKEND), so other builds drop it.
 */
const ClockModesRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <ClockModes /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock-modes/")({
  component: ClockModesRoute,
})
