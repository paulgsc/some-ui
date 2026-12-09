/**
 * On a job or reply that waits on me, the way into its brief, and once I
 * said go, into its plan (JOBMAIL-BRIEF), with Today's list of the jobs I'm
 * getting ready for. Nothing when neither has come.
 */
import type { JSX } from "react"
import { useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import { briefLinks, goingOn } from "@/lib/jobs/briefs"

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
  const { brief, plan, planned } = briefLinks(state, outcomes, owed)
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
          {planned ? W.plan : W.planSoon}
        </Link>
      )}
    </div>
  )
}

/**
 * Today's "Getting ready": each job I said I'll go on with, while nothing
 * has happened to it since, with its plan or word that it is on its way. A
 * job I said go to no longer waits on me, so this is where its plan is. The
 * rows shown as Today opened hold still while it is open (HS1, as Waits on
 * you's do, C1961); one leaves when I say I'm done with it.
 */
export const GettingReady = (): JSX.Element | null => {
  const { state } = useJobs()
  // Read once, as Today opens: the rows this visit shows.
  const [shown] = useState<ReadonlySet<string>>(
    () => new Set(goingOn(state).map((g) => g.outcomeId))
  )
  const [notKept, setNotKept] = useState(false)
  const going = goingOn(state, shown).filter((g) => shown.has(g.outcomeId))
  if (!hasAudience("apk") || going.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{W.gettingReady}</h2>
      {notKept && (
        <Notice tone="warning" onDismiss={() => setNotKept(false)}>
          {W.notKept}
        </Notice>
      )}
      <ul className="flex flex-col gap-2">
        {going.map((g) => (
          <li
            key={g.outcomeId}
            className="bg-card flex flex-col gap-2 rounded-xl border p-3"
          >
            <span className="text-sm font-semibold">
              {W.title(g.company, g.role)}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/jobs/brief/$outcomeId"
                params={{ outcomeId: g.outcomeId }}
                search={{ plan: true }}
                className={LINK}
              >
                {g.planned ? W.plan : W.planSoon}
              </Link>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setNotKept(
                    !phoneJobs().answerOutcome(g.outcomeId, { answer: "done" })
                  )
                }
              >
                {W.doneReady}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
