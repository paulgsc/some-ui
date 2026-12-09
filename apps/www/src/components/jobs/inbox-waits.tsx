/**
 * Jobs › Record's replies that wait in my inbox (C1942): each one home read
 * from mail that asks something of me but named no job it could match, by
 * company only. Read-only here: marking one answered is JOBMAIL-FIRST's
 * `answered` event, in its "Waits on you" view. Never a rejection: the mail
 * pass leaves an unmatched one in the inbox, unread by anyone.
 */
import type { JSX } from "react"

import { waitingReplies } from "@/lib/jobs/course"
import {
  inboxWaitSays,
  inboxWaitsHeading,
  inboxWaitsWhy,
} from "@/lib/jobs/words"
import { sectionHeading } from "@/components/job-reading"

import { useJobs } from "./parts"

export const InboxWaits = (): JSX.Element | null => {
  const { state } = useJobs()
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
            className="border-primary/50 bg-card rounded-xl border p-3 text-sm"
          >
            {inboxWaitSays(w.company, w.event, w.on)}
          </li>
        ))}
      </ul>
    </section>
  )
}
