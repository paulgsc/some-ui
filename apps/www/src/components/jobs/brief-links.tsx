/**
 * On a job or reply that waits on me, the way into its brief, and once I
 * said go, into its plan (JOBMAIL-BRIEF). Nothing when neither has come.
 */
import type { JSX } from "react"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import { briefLinks } from "@/lib/jobs/briefs"

import { useJobs } from "./parts"

const LINK =
  "text-primary self-start text-sm font-semibold underline underline-offset-2"

export const BriefLinks = ({
  outcomes,
  owed,
}: {
  /** Every outcome of the application, or the reply alone, by id. */
  outcomes: ReadonlyArray<string>
  /** The one that waits on me now, if any. */
  owed: string | null
}): JSX.Element | null => {
  const { state } = useJobs()
  const { brief, plan } = briefLinks(state, outcomes, owed)
  // The brief is the phone's alone (the `apk` audience).
  if (!hasAudience("apk") || (brief === null && plan === null)) return null
  return (
    <div className="flex flex-wrap gap-3">
      {brief !== null && (
        <Link
          to="/jobs/brief/$outcomeId"
          params={{ outcomeId: brief }}
          className={LINK}
        >
          {W.read}
        </Link>
      )}
      {plan !== null && (
        <Link
          to="/jobs/brief/$outcomeId"
          params={{ outcomeId: plan }}
          search={{ plan: true }}
          className={LINK}
        >
          {W.plan}
        </Link>
      )}
    </div>
  )
}
