/**
 * Jobs › Record's replies that wait in my inbox (C1942): each one home read
 * from mail that asks something of me but named no job it could match, by
 * company only. Set aside once answered (`outcome-withdrawn`); it stays in
 * the record. Never a rejection: the mail pass leaves an unmatched one in
 * the inbox, unread by anyone.
 */
import type { JSX } from "react"
import { Button } from "@some-ui/shared"

import { phoneJobs } from "@/lib/jobs"
import { waitingReplies } from "@/lib/jobs/course"
import {
  inboxWaitDone,
  inboxWaitSays,
  inboxWaitsHeading,
  inboxWaitsWhy,
} from "@/lib/jobs/words"
import { sectionHeading } from "@/components/job-reading"

import { useJobs } from "./parts"

export const InboxWaits = (): JSX.Element | null => {
  const { state } = useJobs()
  const jobs = phoneJobs()
  const waiting = waitingReplies(state.log)
  if (waiting.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionHeading}>{inboxWaitsHeading}</h2>
      <p className="text-muted-foreground text-xs">{inboxWaitsWhy}</p>
      <ul className="flex flex-col gap-2">
        {waiting.map((w) => (
          <li
            key={w.id}
            className="border-primary/50 bg-card flex items-center justify-between gap-2 rounded-xl border p-3"
          >
            <span className="text-sm">
              {inboxWaitSays(w.company, w.event, w.on)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => jobs.withdrawOutcome(w.id)}
            >
              {inboxWaitDone}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
