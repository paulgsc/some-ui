/**
 * A message an employer left me behind a job board's login (#4715), which no
 * mail says and no run can open: what I pasted of it, and the draft the daily
 * run wrote from it. Read off the record each time, never kept: what I pasted
 * is a `message-read` event, the draft a reply in a morning's digest, known to
 * be its answer by that event's id.
 */
import { addDays, pacificDay } from "@some-ui/core-utils"

import type { JobsState } from "./model"
import { filedAt } from "./sent"
import { byRecorded } from "./standing"

/**
 * The contract epoch from which home keeps a message I read on a job board
 * (paulgsc/server#1887): till this build's own home and the paired one are at
 * least that, nothing offers to paste one and no such event is sent. What I
 * pasted still goes in the decisions file, which an older home keeps whole and
 * the run reads, so its draft comes all the same.
 */
export const MESSAGE_EPOCH = 67

/** Policy (C3222): how many days on from home having a paste its draft is late; the run after it is the next morning's. */
const LATE_AFTER_DAYS = 2

export type BoardMessage =
  /** Nothing pasted, or the newest I read asked for nothing. */
  | { readonly is: "unread" }
  /**
   * Pasted `on` a day, and the run hasn't answered. `isHome` is whether home
   * has it: till then it is on this phone alone. It is late by when home had
   * the file the run reads it from (`filedAt`), never by the paste.
   */
  | {
      readonly is: "asked"
      readonly asks: string
      readonly on: string
      readonly isHome: boolean
      readonly isLate: boolean
    }
  /** Answered by the run of `on`: a draft, or null with only what it lacks. */
  | {
      readonly is: "drafted"
      readonly asks: string
      readonly on: string
      readonly draft: string | null
      readonly lacks: ReadonlyArray<string>
    }

/** Where the message the reply `outcomeId` told of stands on `today`. */
export function boardMessage(
  state: JobsState,
  outcomeId: string,
  today: string
): BoardMessage {
  const { log, digests } = state
  const read = byRecorded(
    log.filter((e) => e.type === "message-read" && e.outcomeId === outcomeId)
  ).at(-1)
  if (read?.type !== "message-read" || read.asks === null)
    return { is: "unread" }
  const { id, asks } = read
  for (const { day, replies = [] } of digests) {
    const reply = replies.find((r) => r.from === id)
    if (reply !== undefined)
      return {
        is: "drafted",
        asks,
        on: day,
        draft: reply.draft,
        lacks: reply.lacks,
      }
  }
  const filed = filedAt(state, id)
  return {
    is: "asked",
    asks,
    on: pacificDay(new Date(read.at)),
    isHome: filed !== null || state.home.received.includes(id),
    isLate:
      filed !== null &&
      today >= addDays(pacificDay(new Date(filed)), LATE_AFTER_DAYS),
  }
}
