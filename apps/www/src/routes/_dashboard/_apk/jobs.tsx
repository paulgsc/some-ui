import type { JSX } from "react"
import { useEffect } from "react"
import { cn } from "@some-ui/core-utils"
import { createFileRoute, Outlet } from "@tanstack/react-router"

import { registerJobsPull } from "@/lib/jobs/pull"
import { useDeclaredFit } from "@/lib/route-bounds"
import { useHomePairing } from "@/components/device-home-glyph"
import { KeptOnHome } from "@/components/jobs/parts"
import type { View } from "@/components/view-strip"
import { ViewStrip } from "@/components/view-strip"

/**
 * The Jobs wing's one screen: today's picks, my own finds, the record, and
 * the interview week (IW5, C396).
 */
const VIEWS = [
  { to: "/jobs", label: "Today", exact: true },
  { to: "/jobs/scout", label: "Scout", exact: false },
  { to: "/jobs/record", label: "Record", exact: false },
  { to: "/jobs/interview", label: "Interview", exact: false },
] as const satisfies ReadonlyArray<View>

/**
 * The Jobs screens, told whether this phone is paired with home, and checked
 * again by a pull (PULL2): the phone's alone.
 */
const KeptOutlet = (): JSX.Element => {
  useEffect(registerJobsPull, [])
  return (
    <KeptOnHome value={useHomePairing()}>
      <Outlet />
    </KeptOnHome>
  )
}

/**
 * A screen under it that fills (a step's deck, C2050) grows with it to the
 * foot of the screen: this layout passes the growth on (`lib/route-bounds`).
 */
const JobsLayout = (): JSX.Element => (
  <div
    className={cn(
      "mx-auto flex w-full max-w-md flex-col gap-4",
      // The screen that fills keeps its own space at the foot.
      useDeclaredFit() === "fills" ? "flex-1" : "pb-6"
    )}
  >
    <ViewStrip label="Jobs" views={VIEWS} />
    {import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
      <KeptOutlet />
    ) : (
      <Outlet />
    )}
  </div>
)

export const Route = createFileRoute("/_dashboard/_apk/jobs")({
  component: JobsLayout,
})
