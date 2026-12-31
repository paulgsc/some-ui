import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { Readings } from "@/components/readings"

/**
 * Home's web app alone: the flag is read inline, so the Android app, which
 * shares this route tree, drops the page's code (vite-env.d.ts).
 */
const ReadingsRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? null : <Readings />

export const Route = createFileRoute("/_dashboard/_lan/readings/")({
  component: ReadingsRoute,
})
