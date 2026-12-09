import { assertNever } from "@some-ui/core-utils"

import { isBriefFileFor, type Brief, type JobBrief } from "./brief"
import type { Decisions } from "./decisions"
import type { MailEvent } from "./mail"
import type { Readiness } from "./next-step"
import { standingAnswers } from "./next-step"
import type { WaitingOutcome } from "./waiting"
import { WAITING_OUTCOMES } from "./waiting"

/**
 * What the brief routine (BRIEF.md) owes on a run, decided by code from what
 * the mailbox holds, so the model only writes words (JOBMAIL-BRIEF, #3789).
 *
 * A job waits on me when an outcome of it is a reply, a screen, an interview
 * or an offer (`WAITING_OUTCOMES`): one the mail pass read (`outcome-…` with
 * a fingerprint, `waiting-…` with only a company) or one I recorded on the
 * phone (a decisions file's `outcomes`). It stops waiting once I take the
 * outcome back, the job is rejected after it, or I answer done or no-go.
 *
 * - **A brief** is owed for each application that waits, once: for its
 *   earliest outcome that waits and that I haven't answered, while the
 *   mailbox holds no brief for the application (`briefs`, by fingerprint,
 *   whatever outcome it was written for). A reply no application was matched
 *   to is its own application. An outcome I answered before a brief came
 *   needs none; a later outcome of the same application gets one. A brief
 *   archived (a month on) no longer counts, so a step a month later gets
 *   the company read afresh.
 * - **A prep** is owed for each outcome whose standing answer is go, while
 *   none for it is held.
 */

/**
 * Policy (C1971): the most files one run writes. Research is slow and each
 * file is read on the phone, so a backlog clears over a few days, oldest
 * first, briefs before preps.
 */
export const MAX_OWED_PER_RUN = 5

/** One outcome that waits on me. */
export type Waiting = {
  readonly outcomeId: string
  readonly fingerprint: string | null
  /** The company, when only the reply named it; otherwise the fingerprint names it. */
  readonly company: string | null
  readonly step: WaitingOutcome
  /** When it happened, for the earliest of an application. */
  readonly on: string
}

export type Owed =
  | ({ readonly kind: "brief" } & Waiting)
  | ({
      readonly kind: "prep"
      readonly readiness: Readiness | null
    } & Waiting)

/** The next step an outcome asks of me, or `undefined` for one that asks nothing. */
const stepOf = (outcome: string): WaitingOutcome | undefined =>
  WAITING_OUTCOMES.find((step) => step === outcome)

/** What the mailbox holds that the routine reads, each file already parsed. */
export type OwedInput = {
  /** The `outcome` folder's files. */
  readonly mail: ReadonlyArray<MailEvent>
  /** The `decisions` folder's files. */
  readonly decisions: ReadonlyArray<Decisions>
  /** The names the `brief` folder holds. */
  readonly held: ReadonlyArray<string>
  /** The briefs the `brief` folder holds (`job-brief-…`), each parsed. */
  readonly briefs: ReadonlyArray<Brief>
}

/** Every outcome that waits on me, and the applications rejected, from `input`. */
function waitingOf(input: OwedInput): ReadonlyArray<Waiting> {
  const withdrawn = new Set(
    input.decisions.flatMap((d) => d.withdrawals.map((w) => w.outcome))
  )
  // The day each application was last rejected, so a wait from before it is over.
  const rejected = new Map<string, string>()
  const reject = (fingerprint: string, on: string): void => {
    const held = rejected.get(fingerprint)
    if (held === undefined || on > held) rejected.set(fingerprint, on)
  }
  const all = new Map<string, Waiting>()
  /** An outcome of an application: a rejection ends its waits, a next step is one. */
  const outcome = (
    id: string,
    fingerprint: string,
    said: string,
    on: string
  ): void => {
    if (said === "rejected") reject(fingerprint, on)
    const step = stepOf(said)
    if (step === undefined) return
    all.set(id, { outcomeId: id, fingerprint, company: null, step, on })
  }
  for (const event of input.mail) {
    if (withdrawn.has(event.id)) continue
    switch (event.schema) {
      case "some-ui.job-outcome/1": {
        outcome(event.id, event.fingerprint, event.outcome, event.on)
        break
      }
      case "some-ui.job-waiting/1": {
        all.set(event.id, {
          outcomeId: event.id,
          fingerprint: null,
          company: event.company,
          step: event.outcome,
          on: event.on,
        })
        break
      }
      // An application asks nothing of me until a reply to it does.
      case "some-ui.job-application/1": {
        break
      }
      default: {
        return assertNever(event)
      }
    }
  }
  for (const file of input.decisions) {
    for (const o of file.outcomes) {
      if (!withdrawn.has(o.id)) outcome(o.id, o.fingerprint, o.event, o.on)
    }
  }
  return [...all.values()]
    .filter((w) => {
      const until =
        w.fingerprint === null ? undefined : rejected.get(w.fingerprint)
      return until === undefined || until < w.on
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

const held = (
  input: OwedInput,
  kind: JobBrief["kind"],
  outcomeId: string
): boolean => input.held.some((name) => isBriefFileFor(name, kind, outcomeId))

/**
 * What the run owes, briefs first, each in the order its outcome happened:
 * this run's share (`MAX_OWED_PER_RUN`), and how many wait for a later run.
 */
export function owed(input: OwedInput): {
  readonly now: ReadonlyArray<Owed>
  readonly later: number
} {
  const all = everyOwed(input)
  return {
    now: all.slice(0, MAX_OWED_PER_RUN),
    later: Math.max(0, all.length - MAX_OWED_PER_RUN),
  }
}

function everyOwed(input: OwedInput): ReadonlyArray<Owed> {
  const waiting = waitingOf(input)
  const standing = standingAnswers(input.decisions.flatMap((d) => d.nextSteps))
  const application = (w: Waiting): string => w.fingerprint ?? w.outcomeId
  // Every application a held brief covers, whichever outcome it was for.
  const briefed = new Set(input.briefs.map((b) => b.fingerprint ?? b.outcomeId))
  const briefs: Array<Owed> = []
  for (const w of waiting) {
    const key = application(w)
    if (briefed.has(key) || standing.has(w.outcomeId)) continue
    briefed.add(key)
    briefs.push({ kind: "brief", ...w })
  }
  const preps: Array<Owed> = waiting.flatMap((w) => {
    const answer = standing.get(w.outcomeId)
    if (answer?.answer !== "go" || held(input, "prep", w.outcomeId)) return []
    return [{ kind: "prep", ...w, readiness: answer.readiness ?? null }]
  })
  return [...briefs, ...preps]
}
