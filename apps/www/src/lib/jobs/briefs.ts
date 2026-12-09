/**
 * The brief and the prep plan a job that waits on me has (JOBMAIL-BRIEF,
 * #3789): which of the files home served stands for an outcome, and what I
 * answered it. Pure: the screens read it from the record.
 *
 * A brief is written once per application, for its first outcome that
 * waited, so a later outcome of the same application finds it by the
 * application's fingerprint. A prep plan is written for the outcome I said
 * go to. Of several versions, the highest `-rN` stands (`standingBriefs`),
 * whatever order home served them in.
 */
import type { Brief, Prep } from "@some-ui/job-desk"
import { standingBriefs } from "@some-ui/job-desk"

import { standingAnswers } from "./course"
import type { JobEvent, JobsState } from "./model"

/** What a job that waits on me has: its brief, its plan, and my standing answer. */
export type BriefView = {
  readonly brief: Brief | null
  readonly prep: Prep | null
  readonly answer: (JobEvent & { type: "answered" }) | null
}

/** The application an outcome or reply answers, by fingerprint; null for a reply no application was matched to. */
function fingerprintOf(state: JobsState, outcomeId: string): string | null {
  const event = state.log.find((e) => e.id === outcomeId)
  return event?.type === "outcome" ? event.fingerprint : null
}

/** The brief, plan and answer for the outcome or reply recorded as `outcomeId`. */
export function briefView(state: JobsState, outcomeId: string): BriefView {
  const standing = [...standingBriefs(state.briefs).values()]
  const fingerprint = fingerprintOf(state, outcomeId)
  const brief =
    standing.find(
      (f): f is Brief =>
        f.kind === "brief" &&
        (f.outcomeId === outcomeId ||
          (fingerprint !== null && f.fingerprint === fingerprint))
    ) ?? null
  const prep =
    standing.find(
      (f): f is Prep => f.kind === "prep" && f.outcomeId === outcomeId
    ) ?? null
  return {
    brief,
    prep,
    answer: standingAnswers(state.log).get(outcomeId) ?? null,
  }
}

/**
 * Where a card on Jobs leads for one application or reply, by outcome id:
 * to its brief while something of it waits on me (`owed`) and a brief has
 * come, and to its plan when I said go to one of `outcomes`, the newest.
 */
export function briefLinks(
  state: JobsState,
  outcomes: ReadonlyArray<string>,
  owed: string | null
): { readonly brief: string | null; readonly plan: string | null } {
  const answers = standingAnswers(state.log)
  const went = outcomes
    .flatMap((id) => {
      const a = answers.get(id)
      return a?.answer === "go" ? [a] : []
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .at(0)
  return {
    brief: owed !== null && briefView(state, owed).brief !== null ? owed : null,
    plan: went?.outcomeId ?? null,
  }
}
