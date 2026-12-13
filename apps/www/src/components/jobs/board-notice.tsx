/**
 * A reply that is a job board's message notice (MAIL.md step 5, C2235):
 * the board's name as a badge, in words, never colour alone, and beside it
 * that the message waits on the board with its words unknown here. Nothing
 * for any other reply.
 */
import type { JSX } from "react"
import type { Board } from "@some-ui/job-desk"
import { Badge } from "@some-ui/shared"

import { boardNoticeBadge, boardNoticeSays } from "@/lib/jobs/words"

/** The board's badge alone, as a recorded reply's chip carries it. */
export const BoardOf = ({
  board,
}: {
  board: Board | null
}): JSX.Element | null =>
  board === null ? null : (
    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
      {boardNoticeBadge(board)}
    </Badge>
  )

/** The badge, and what the notice means, where the reply waits on me. */
export const BoardNotice = ({
  board,
}: {
  board: Board | null
}): JSX.Element | null =>
  board === null ? null : (
    <span className="flex flex-wrap items-center gap-1.5">
      <BoardOf board={board} />
      <span className="text-muted-foreground text-xs">
        {boardNoticeSays(board)}
      </span>
    </span>
  )
