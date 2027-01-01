import { z } from "zod"

import type { Applications } from "./applications"
import type { MailEvent } from "./mail"
import { standingAnswers } from "./next-step"
import { EventIdSchema, text } from "./shared"

/**
 * What a message behind a login asks (#4715): a job board keeps what an
 * employer wrote on its own pages, so no run can read it, and I paste it. A
 * decisions file carries each I read (`messages`), and the daily run answers
 * with a draft (`replies` in its digest), which I send there myself: nothing
 * here writes to a board.
 */

/** The longest text I may paste, as a scout's (`MAX_POSTING_TEXT`). */
export const MAX_ASKS = 20_000

/** One line of what a draft lacks, and how many there may be: each is for me to read at a glance. */
const MAX_LACK = 200
const MAX_LACKS = 12

/** A message I read, by the request its notice was kept as. */
export const MessageReadSchema = z.object({
  /** The phone's id for the event. */
  id: EventIdSchema,
  /** The request, by its event id. */
  outcomeId: EventIdSchema,
  at: z.iso.datetime(),
  /** What it says it wants, as I pasted it; null when it asked for nothing. */
  asks: text.max(MAX_ASKS).nullable(),
})

/** What a run drafted for one. */
export const ReplySchema = z.object({
  outcomeId: EventIdSchema,
  /** The message it answers, by its event id: one pasted again is another. */
  from: EventIdSchema,
  /** The answer, ready to paste there; null when nothing I hold could make one. */
  draft: text.nullable(),
  /** What they ask that I hold nothing for, each for me to fill in; never guessed at. */
  lacks: z.array(text.max(MAX_LACK)).max(MAX_LACKS),
})

type MessageRead = z.infer<typeof MessageReadSchema>

/** A message that waits for a draft, and where what the application holds is. */
type ReplyOwed = {
  /** The message, by its event id: the reply's `from`. */
  readonly from: string
  readonly outcomeId: string
  /** Its application, or null when the request matched none. */
  readonly fingerprint: string | null
  /** The company, when only the request names it. */
  readonly company: string | null
  /** The pick it was applied to from, by its digest's day, when it was one. */
  readonly pick: { readonly day: string; readonly pickId: string } | null
}

/**
 * The messages that wait for a draft, oldest first: of each request the newest
 * I read, when it asks for something, no digest answered that very one, and I
 * haven't said since that the request is done or not for me. Code decides it,
 * so the run only writes. An older one that reaches the run after a newer was
 * drafted gets a draft too: too many is better than one lost, and the draft's
 * `from` says which message it answers.
 */
export function repliesOwed({
  messages,
  replies,
  mail,
  applications: { picks, recorded },
}: {
  readonly messages: ReadonlyArray<MessageRead>
  /** Every reply of the digests since the oldest message. */
  readonly replies: ReadonlyArray<Pick<z.infer<typeof ReplySchema>, "from">>
  /** The files kept of the requests' own emails. */
  readonly mail: ReadonlyArray<MailEvent>
  readonly applications: Applications
}): ReadonlyArray<ReplyOwed> {
  const answered = new Set(replies.map((r) => r.from))
  const answers = standingAnswers(recorded.flatMap((d) => d.nextSteps))
  const newest = new Map<string, MessageRead>()
  for (const message of messages) {
    const held = newest.get(message.outcomeId)
    const isLater =
      held === undefined ||
      Date.parse(message.at) > Date.parse(held.at) ||
      (Date.parse(message.at) === Date.parse(held.at) && message.id > held.id)
    if (isLater) newest.set(message.outcomeId, message)
  }
  const isOver = ({ outcomeId, at }: MessageRead): boolean => {
    const mine = answers.get(outcomeId)
    return (
      (mine?.answer === "done" || mine?.answer === "no-go") &&
      Date.parse(mine.at) > Date.parse(at)
    )
  }
  return [...newest.values()]
    .filter((m) => m.asks !== null && !answered.has(m.id) && !isOver(m))
    .sort(
      (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1)
    )
    .map(({ id, outcomeId }) => {
      const told = mail.find((e) => e.id === outcomeId)
      const fingerprint =
        (told?.schema === "some-ui.job-outcome/1"
          ? told.fingerprint
          : recorded.flatMap((d) => d.outcomes).find((o) => o.id === outcomeId)
              ?.fingerprint) ?? null
      const pick = picks
        .filter((p) => p.fingerprint === fingerprint)
        .reduce<(typeof picks)[number] | null>(
          (held, p) => (held === null || p.day > held.day ? p : held),
          null
        )
      return {
        from: id,
        outcomeId,
        fingerprint,
        company: told?.schema === "some-ui.job-waiting/1" ? told.company : null,
        pick: pick === null ? null : { day: pick.day, pickId: pick.pickId },
      }
    })
}
