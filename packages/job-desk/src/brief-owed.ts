import { assertNever } from "@some-ui/core-utils"

import type { Recorded } from "./applications"
import { isBriefFileFor } from "./brief"
import type { MailEvent } from "./mail"
import { standingAnswers } from "./next-step"
import { settledIn, stepState } from "./step"
import type { WaitingOutcome } from "./waiting"
import { WAITING_OUTCOMES } from "./waiting"

/**
 * Which replies the mail pass (MAIL.md, "The deck") owes a brief on a run,
 * decided by code from what the mailbox holds, so the model only reads the
 * message and writes words (JOBMAIL-STEP, #3789).
 *
 * A brief is owed for each reply the pass read that asks me for a next step
 * (an `outcome-mail-…` that is a reply, a screen, an interview or an offer,
 * or a `waiting-mail-…`), while all of these hold:
 *
 * - the mailbox holds no brief for it (`job-brief-<its id>…`, any revision);
 * - I haven't answered it (`nextSteps`: scheduled,
 *   done, no-go, or a retired go);
 * - I haven't taken it back (`withdrawals`);
 * - its application wasn't rejected after it (by mail or on the phone);
 * - it is from no earlier than `since` (#4295);
 * - my mail hasn't shown its step done, called off or lapsed.
 *
 * Each next step gets its own deck, since its first card is that step: a
 * later reply of the same application gets one of its own. A reply recorded
 * on the phone has no message to read, so it gets none.
 */

/**
 * Policy (C1971's successor): the most briefs one run writes. Research is
 * slow, so a backlog clears over a few days, oldest first.
 */
export const MAX_OWED_PER_RUN = 5

/** One reply that asks me for a next step, and owes a brief. */
export type Owed = {
  /** `mail-<Gmail message id>`: the message to read the step from. */
  readonly outcomeId: string
  readonly fingerprint: string | null
  /** The company, when only the reply named it; otherwise the fingerprint names it. */
  readonly company: string | null
  readonly outcome: WaitingOutcome
  /** The reply's sent day, for the oldest first. */
  readonly on: string
  /** When the reply was sent, to tell it from a rejection the same day. */
  readonly sent: string
}

/** What the mailbox holds that the pass reads, each file already parsed. */
export type OwedInput = {
  /** The `outcome` folder's files. */
  readonly mail: ReadonlyArray<MailEvent>
  /** What I recorded on the phone (`applicationsOf`). */
  readonly recorded: ReadonlyArray<Recorded>
  /**
   * The first day `recorded` covers: a reply from before it asks nothing of
   * me any more, since what I said of it is no longer there to read.
   */
  readonly since: string
  /** The names the `brief` folder holds. */
  readonly held: ReadonlyArray<string>
  /** The day new mail is from: what came before it and isn't booked waits for all of that (C3220). */
  readonly start?: string
}

/** The step a reply asks of me, or `undefined` for one that asks nothing. */
const stepOf = (outcome: string): WaitingOutcome | undefined =>
  WAITING_OUTCOMES.find((step) => step === outcome)

/** Every reply read from mail that asks me a next step, oldest first, less those a rejection ended. */
export function waitingOf(input: OwedInput): ReadonlyArray<Owed> {
  const withdrawn = new Set(
    input.recorded.flatMap((d) => d.withdrawals.map((w) => w.outcome))
  )
  // When each application was last rejected, so a wait from before it is
  // over: by day, and within a day by when it was sent, when mail says.
  const rejected = new Map<string, { on: string; sent: string | null }>()
  const reject = (
    fingerprint: string,
    on: string,
    sent: string | null
  ): void => {
    const held = rejected.get(fingerprint)
    if (
      held === undefined ||
      on > held.on ||
      (on === held.on &&
        sent !== null &&
        (held.sent === null || Date.parse(sent) > Date.parse(held.sent)))
    )
      rejected.set(fingerprint, { on, sent })
  }
  const all: Array<Owed> = []
  for (const event of input.mail) {
    if (withdrawn.has(event.id)) continue
    switch (event.schema) {
      case "some-ui.job-outcome/1": {
        if (event.outcome === "rejected")
          reject(event.fingerprint, event.on, event.sent)
        const outcome = stepOf(event.outcome)
        if (outcome === undefined) break
        all.push({
          outcomeId: event.id,
          fingerprint: event.fingerprint,
          company: null,
          outcome,
          on: event.on,
          sent: event.sent,
        })
        break
      }
      case "some-ui.job-waiting/1": {
        all.push({
          outcomeId: event.id,
          fingerprint: null,
          company: event.company,
          outcome: event.outcome,
          on: event.on,
          sent: event.sent,
        })
        break
      }
      // An application asks nothing of me until a reply to it does, and
      // neither a step's settlement, news that it goes on, what ties an email
      // to others nor a job a board suggested asks anything.
      case "some-ui.job-application/1":
      case "some-ui.job-step/1":
      case "some-ui.job-booking/1":
      case "some-ui.job-going-on/1":
      case "some-ui.job-ties/1":
      case "some-ui.job-suggestion/1": {
        break
      }
      default: {
        return assertNever(event)
      }
    }
  }
  for (const file of input.recorded) {
    for (const o of file.outcomes) {
      if (o.event === "rejected" && !withdrawn.has(o.id))
        reject(o.fingerprint, o.on, null)
    }
  }
  return all
    .filter((w) => {
      const until =
        w.fingerprint === null ? undefined : rejected.get(w.fingerprint)
      // A rejection the same day ends it only when it was sent after; with
      // no time to tell (one recorded on the phone), the reply stays owed.
      return (
        w.on >= input.since &&
        (until === undefined ||
          until.on < w.on ||
          (until.on === w.on &&
            (until.sent === null ||
              Date.parse(until.sent) < Date.parse(w.sent))))
      )
    })
    .sort((a, b) =>
      a.on === b.on
        ? a.outcomeId < b.outcomeId
          ? -1
          : 1
        : a.on < b.on
          ? -1
          : 1
    )
}

/**
 * What the run owes, a step already booked first, by its day, then new mail
 * before any from before `start`, each in the order its reply was sent: this run's share
 * (`MAX_OWED_PER_RUN`), and how many wait for a later run.
 */
export function owed(input: OwedInput): {
  readonly now: ReadonlyArray<Owed>
  readonly later: number
} {
  const answered = standingAnswers(input.recorded.flatMap((d) => d.nextSteps))
  const settled = settledIn(input.mail)
  const isOlder = (w: Owed): boolean => w.on < (input.start ?? "")
  const all = waitingOf(input)
    .flatMap((w) => {
      const state = stepState(null, settled.get(w.outcomeId) ?? null)
      return answered.has(w.outcomeId) ||
        (state.state !== "owed" && state.state !== "scheduled") ||
        input.held.some((name) => isBriefFileFor(name, w.outcomeId))
        ? []
        : [{ w, on: state.state === "scheduled" ? state.on : null }]
    })
    // The sort keeps the order of those that name no day.
    .sort(
      (a, b) =>
        (a.on ?? "9999").localeCompare(b.on ?? "9999") ||
        Number(isOlder(a.w)) - Number(isOlder(b.w))
    )
    .map(({ w }) => w)
  return {
    now: all.slice(0, MAX_OWED_PER_RUN),
    later: Math.max(0, all.length - MAX_OWED_PER_RUN),
  }
}
