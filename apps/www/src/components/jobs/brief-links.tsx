/**
 * On a job or reply, the way into its next step's deck (JOBMAIL-STEP), with
 * Today's list of the steps I scheduled and haven't done. Nothing when no
 * deck has come.
 */
import type { JSX } from "react"
import { useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"
import { booked, briefLink } from "@/lib/jobs/briefs"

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
  const brief = briefLink(state, outcomes, owed)
  // The deck is the phone's alone (the `apk` audience).
  if (!hasAudience("apk") || brief === null) return null
  return (
    <Link
      to="/jobs/brief/$outcomeId"
      params={{ outcomeId: brief }}
      className={LINK}
    >
      {W.read}
    </Link>
  )
}

/**
 * Today's "Coming up": each step I scheduled and haven't said is done,
 * soonest first, with the way back into its deck for their page. A step I
 * scheduled no longer waits on me to decide, so this is where it is. The
 * rows shown as Today opened hold still while it is open (HS1, as Waits on
 * you's do, C1961); one leaves when I say it's done.
 */
export const ComingUp = (): JSX.Element | null => {
  const { state } = useJobs()
  // Read once, as Today opens: the rows this visit shows.
  const [shown] = useState<ReadonlySet<string>>(
    () => new Set(booked(state).map((b) => b.outcomeId))
  )
  const [notKept, setNotKept] = useState(false)
  const rows = booked(state, shown).filter((b) => shown.has(b.outcomeId))
  if (!hasAudience("apk") || rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{W.comingUp}</h2>
      {notKept && (
        <Notice tone="warning" onDismiss={() => setNotKept(false)}>
          {W.notKept}
        </Notice>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((b) => (
          <li
            key={b.outcomeId}
            className="bg-card flex flex-col gap-2 rounded-xl border p-3"
          >
            <span className="text-sm font-semibold">
              {W.title(b.company, b.role)}
            </span>
            <span className="text-muted-foreground text-xs">
              {W.booked(b.kind, b.on)}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {b.brief && (
                <Link
                  to="/jobs/brief/$outcomeId"
                  params={{ outcomeId: b.outcomeId }}
                  className={LINK}
                >
                  {W.read}
                </Link>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setNotKept(
                    !phoneJobs().answerOutcome(b.outcomeId, { answer: "done" })
                  )
                }
              >
                {W.doneBooked}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
