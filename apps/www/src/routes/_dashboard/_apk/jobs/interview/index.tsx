import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { ComingUp } from "@/components/jobs/brief-links"
import { InterviewPage } from "@/components/jobs/interview/week"

/**
 * The phone's alone: the flag is read inline, so other builds drop the page
 * (vite-env.d.ts, VITE_DEVICE_BACKEND), as the layout's does.
 */
const Interview = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <div className="flex flex-col gap-6">
      <ComingUp only="appointments" />
      <InterviewPage />
    </div>
  ) : null

/** What is booked, then, apart from it, the interview week's own page (IW8): today's question, Scripts and the rest. */
export const Route = createFileRoute("/_dashboard/_apk/jobs/interview/")({
  component: Interview,
})
