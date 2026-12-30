import { assertNever, pacificDay } from "@some-ui/core-utils"

import { messageOf } from "./ask-id"
import type { OwedInput } from "./brief-owed"
import type { MailEvent } from "./mail"
import { standingAnswers } from "./next-step"
import { noticeBoardOf } from "./outcome"
import { type Seen, verdictsOf } from "./seen"

/**
 * Which messages the mail pass may trash, decided by the message and never by
 * one ask of it (#4555, gate 1): one email may hold several asks, or reject
 * one job and ask about another, and trashing it for one would lose the
 * others.
 *
 * TM1 (promise, Change-Kind: story):
 * - Claim: a message is given to trash only when every file kept of it lets
 *   it go. A file lets it go when it is a rejection or a viewed, a board's
 *   notice of a known application, or a confirmation; or an ask I let pass
 *   and nothing else. An ask I haven't answered, or answered any other way,
 *   an outcome I took back, what a message says of a booking, and news that
 *   an application goes on, hold it.
 * - Family: every mix of up to three files of one message, over what each is
 *   and what I said of it, in any order, and an id that names the message in
 *   no form an ask has.
 * - Tolerance: a file kept before an ask's id named its message, or one the
 *   phone recorded, is its own message. What a message asks and the pass
 *   never kept isn't known here, so a rejection beside it is kept only
 *   after it (MAIL.md, step 6), and what no check has settled is held by TM2,
 *   below. A step's settlement names no message.
 * - Proof: `__tests__/trash.test.ts`, which goes through the whole Family.
 */

/** Why a message may go: I let its asks pass, or it asks nothing. */
type Leave = "let-pass" | "asks-nothing"

/** A mail id's message, though what follows it is no ask's `-a2` to `-a9`. */
const NEAR_ASK_ID = /^mail-([0-9a-f]+)/i
/** The message at the end of a booking's id. */
const BOOKING_MESSAGE = /-([0-9a-f]+)(?:-a\d+)?$/

type From = {
  readonly message: string
  /** Whether the id names it as an ask's does; one that doesn't holds it. */
  readonly isSure: boolean
}

/** The message a kept file was read from, or null when it names none. */
function messageIn(e: MailEvent): From | null {
  switch (e.schema) {
    case "some-ui.job-outcome/1":
    case "some-ui.job-waiting/1":
    case "some-ui.job-application/1":
    case "some-ui.job-going-on/1": {
      const sure = messageOf(e.id)
      if (sure !== null) return { message: sure, isSure: true }
      const near = NEAR_ASK_ID.exec(e.id)?.[1]?.toLowerCase()
      return near === undefined
        ? { message: e.id, isSure: true }
        : { message: near, isSure: false }
    }
    case "some-ui.job-booking/1": {
      const message = BOOKING_MESSAGE.exec(e.id)?.[1]
      return message === undefined ? null : { message, isSure: true }
    }
    case "some-ui.job-step/1": {
      return null
    }
    default: {
      return assertNever(e)
    }
  }
}

/**
 * The `mail-<message id>` of each message that may go, by why, from the
 * outcomes taken back (`withdrawn`): once I let any ask of it pass it is
 * `let-pass`, and `asks-nothing` otherwise, so no message is in both.
 */
export function trashable(
  { mail, recorded }: Pick<OwedInput, "mail" | "recorded">,
  withdrawn: ReadonlySet<string>
): Readonly<Record<Leave, ReadonlyArray<string>>> {
  const answers = standingAnswers(recorded.flatMap((d) => d.nextSteps))
  /** Why this file lets its message go, or null when it holds it. */
  const leaves = (e: MailEvent): Leave | null => {
    const isLetPass =
      answers.get(e.id)?.answer === "no-go" && !withdrawn.has(e.id)
    switch (e.schema) {
      case "some-ui.job-application/1": {
        return "asks-nothing"
      }
      case "some-ui.job-outcome/1": {
        const asksNothing =
          e.outcome === "rejected" ||
          e.outcome === "viewed" ||
          (e.outcome === "reply" && noticeBoardOf(e.note) !== undefined)
        if (isLetPass) return "let-pass"
        return asksNothing && !withdrawn.has(e.id) ? "asks-nothing" : null
      }
      case "some-ui.job-waiting/1": {
        return isLetPass ? "let-pass" : null
      }
      case "some-ui.job-booking/1":
      case "some-ui.job-going-on/1":
      case "some-ui.job-step/1": {
        return null
      }
      default: {
        return assertNever(e)
      }
    }
  }
  const messages = new Map<string, Leave | null>()
  for (const e of mail) {
    const from = messageIn(e)
    if (from === null) continue
    const { message, isSure } = from
    const [held, own] = [messages.get(message), isSure ? leaves(e) : null]
    messages.set(
      message,
      held === null || own === null ? null : held === "let-pass" ? held : own
    )
  }
  const going = (why: Leave): ReadonlyArray<string> =>
    [...messages]
      .flatMap(([message, leave]) =>
        leave === why
          ? [
              messageOf(`mail-${message}`) === null
                ? message
                : `mail-${message}`,
            ]
          : []
      )
      .sort()
  return {
    "let-pass": going("let-pass"),
    "asks-nothing": going("asks-nothing"),
  }
}

/**
 * Of `ids`, the messages `trashable` gives, those a check has settled for
 * good. What was kept of any other may be a part of what it says, so when in
 * doubt nothing is trashed.
 *
 * TM2 (promise, Change-Kind: story):
 * - Claim: with a start day, `finish` and `steps` print for the trash no
 *   message whose newest entry in `lists` is `unsure` or `failed`, nor one in
 *   no list with a file kept of it sent on that day or after.
 * - Family: a message's entries (each class, or none, in one list or several,
 *   in any order); when each file kept of it was sent, about the start day;
 *   where a run stopped (a file refused, one that couldn't be made to pass,
 *   cut off before its list, cut off before the trash).
 * - Tolerance: one in no list whose files were all sent before the start day
 *   is the older pass's, which kept one file of each. One whose list the
 *   mailbox has archived is held, and stays in the inbox. A file the mailbox took
 *   and home then refuses isn't known here: the two hold it to one shape, and
 *   Gmail keeps what is trashed for 30 days. What the session itself picks to
 *   trash (promotions, confirmations already known) is its text's to hold.
 * - Proof: `__tests__/settled.test.ts`.
 */
export function settledOnly(
  ids: ReadonlyArray<string>,
  {
    mail,
    start,
    lists,
  }: {
    readonly mail: ReadonlyArray<MailEvent>
    readonly start: string
    readonly lists: ReadonlyArray<Seen>
  }
): ReadonlyArray<string> {
  const verdicts = verdictsOf(lists)
  const since = new Set(
    mail.flatMap((e) => {
      const from = messageIn(e)
      return from !== null &&
        "sent" in e &&
        pacificDay(new Date(e.sent)) >= start
        ? [from.message]
        : []
    })
  )
  return ids.filter((id) => {
    const message = messageOf(id) ?? id
    const is = verdicts.get(message)
    return is === undefined
      ? !since.has(message)
      : is !== "unsure" && is !== "failed"
  })
}
