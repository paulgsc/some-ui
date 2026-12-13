/**
 * One reply in my inbox that waits on me (C1942): one home read from mail
 * that asks something of me but named no job it could match, by company
 * only. It sits in Jobs › Today's Waits on you with the applications that
 * wait, and leaves it once I say I did my part (`answered`); it stays in the
 * record. Never a rejection: the mail pass leaves an unmatched one in the
 * inbox, unread by anyone.
 */
import type { JSX } from "react"
import { Button, useConfirmSheet } from "@some-ui/shared"

import { phoneJobs } from "@/lib/jobs"
import { stepKindOf } from "@/lib/jobs/briefs"
import { noticeBoard } from "@/lib/jobs/course"
import type { JobEvent } from "@/lib/jobs/model"
import {
  didMyPart,
  didMyPartAsk,
  didMyPartWhy,
  inboxWaitSays,
  inboxWaitsWhy,
} from "@/lib/jobs/words"

import { BoardNotice } from "./board-notice"
import { BriefLinks } from "./brief-links"
import { useJobs } from "./parts"

export const InboxWait = ({
  reply,
}: {
  reply: JobEvent & { type: "mail-waiting" }
}): JSX.Element => {
  const { ask, sheet } = useConfirmSheet()
  const { state } = useJobs()
  return (
    <li className="border-primary/50 bg-card flex flex-col gap-2 rounded-xl border p-3">
      <span className="text-sm font-semibold">
        {inboxWaitSays(
          reply.company,
          reply.event,
          reply.on,
          stepKindOf(state, reply.id)
        )}
      </span>
      <BoardNotice board={noticeBoard(state.log, reply.id)} />
      <span className="text-muted-foreground text-xs">{inboxWaitsWhy}</span>
      <BriefLinks outcomes={[reply.id]} owed={reply.id} />
      <Button
        type="button"
        size="sm"
        className="self-start"
        onClick={() =>
          ask({
            title: didMyPartAsk(reply.company),
            description: didMyPartWhy,
            confirm: didMyPart,
            onConfirm: () => phoneJobs().answerOutcome(reply.id),
          })
        }
      >
        {didMyPart}
      </Button>
      {sheet}
    </li>
  )
}
