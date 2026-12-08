/**
 * The applications on the Jobs log (`./model`): every pick taken, the
 * outcomes that stand for it, and its course (applying, unsent, waiting or
 * ended) with what a later outcome could still say.
 */
import { addDays } from "@some-ui/core-utils"
import type { Pick } from "@some-ui/job-desk"

import { digestOf } from "./digests"
import type { DebriefResult, JobEvent, JobsState, Outcome } from "./model"
import type { Progress } from "./standing"
import { debriefOf, progressOf } from "./standing"

export type Application = {
  day: string
  pick: Pick
  progress: Progress
  /** The outcomes that stand, oldest first: by day, then by when within it. */
  outcomes: ReadonlyArray<{
    id: string
    event: Outcome
    on: string
    /** When it was recorded: for one home read from mail, when the reply was sent. */
    at: string
  }>
}

/** The outcomes in `log` that no event withdrew, oldest first. */
export function standingOutcomes(
  log: ReadonlyArray<JobEvent>
): ReadonlyArray<JobEvent & { type: "outcome" }> {
  const withdrawn = new Set(
    log.flatMap((e) => (e.type === "outcome-withdrawn" ? [e.outcomeId] : []))
  )
  return log.filter(
    (e): e is JobEvent & { type: "outcome" } =>
      e.type === "outcome" && !withdrawn.has(e.id)
  )
}

/** Every pick taken, newest first, with what has happened since. */
export function applicationsOf(state: JobsState): ReadonlyArray<Application> {
  const seen = new Set<string>()
  const found: Array<Application> = []
  const standing = standingOutcomes(state.log)
  for (const e of [...state.log].reverse()) {
    if (e.type !== "taken") continue
    const key = `${e.day}/${e.pickId}`
    if (seen.has(key)) continue
    seen.add(key)
    const pick = digestOf(state, e.day)?.picks.find((p) => p.id === e.pickId)
    const progress = progressOf(state, e.day, e.pickId)
    if (!pick || progress.kind === "passed" || progress.kind === "archived")
      continue
    // By the day each happened, then when within it: an outcome home read
    // from mail reaches the log when the phone next hears from home, which
    // can be after one recorded since (#3789). Its `at` is when the reply was sent.
    const outcomes = standing
      .flatMap((o) =>
        o.fingerprint === e.fingerprint
          ? [{ id: o.id, event: o.event, on: o.on, at: o.at }]
          : []
      )
      .sort(
        (a, b) =>
          a.on.localeCompare(b.on) || Date.parse(a.at) - Date.parse(b.at)
      )
    found.push({ day: e.day, pick, progress, outcomes })
  }
  return found
}

/** The steps an application climbs, in order. */
const STAGES = ["viewed", "reply", "screen", "interview", "offer"] as const

/** An outcome after which nothing more is expected of an application. */
const ENDINGS = ["offer", "rejected", "no-reply-30d"] as const

type Ending = (typeof ENDINGS)[number]

/** Days an application waits with no reply before it can be said to have had none. */
const NO_REPLY_DAYS = 30

/**
 * Where an application stands, and what can still be said of it:
 * - `applying`: not debriefed yet, so nothing has come of it;
 * - `unsent`: debriefed as given up or closed, so nothing can come of it;
 * - `waiting`: sent on `since`, its furthest stage so far (null for none),
 *   and the outcomes still ahead of it;
 * - `ended`: sent on `since`, its newest outcome an ending, on `on`. `next`
 *   is what a later outcome could still say (a stage past `reached`, or a
 *   rejection after the silence), offered only when asked, since the log
 *   keeps the ending and the newest outcome is the one that stands.
 */
export type Course =
  | { kind: "applying" }
  | { kind: "unsent"; result: Exclude<DebriefResult, "submitted"> }
  | {
      kind: "waiting"
      since: string
      reached: Outcome | null
      next: ReadonlyArray<Outcome>
    }
  | {
      kind: "ended"
      since: string
      by: Ending
      on: string
      reached: Outcome | null
      next: ReadonlyArray<Outcome>
    }

/**
 * The outcomes after which the next step is the owner's: a reply that asks
 * something, a screen or an assessment, an interview to set up, an offer
 * to answer (#3789: what the jobs run reads from mail shows here).
 */
type Yours = Exclude<(typeof STAGES)[number], "viewed">

/** Every stage past `viewed`, so a stage added to `STAGES` waits on you too. */
const YOURS: ReadonlyArray<Yours> = STAGES.filter(
  (o): o is Yours => o !== "viewed"
)

/** What an application's standing waits on its owner for, or `null` when nothing does. */
export function waitsOnYou(course: Course): Yours | null {
  const standing =
    course.kind === "waiting"
      ? course.reached
      : course.kind === "ended"
        ? course.by
        : null
  return YOURS.find((o) => o === standing) ?? null
}

function isEnding(o: Outcome): o is Ending {
  return ENDINGS.some((e) => e === o)
}

/** An application's course on local day `today`, its debrief day by `dayOf`. */
export function courseOf(
  state: JobsState,
  application: Application,
  today: string,
  dayOf: (at: Date) => string
): Course {
  const { progress } = application
  if (progress.kind !== "done") return { kind: "applying" }
  if (progress.result !== "submitted")
    return { kind: "unsent", result: progress.result }
  const debrief = debriefOf(state, application.day, application.pick.id)
  const since = debrief ? dayOf(new Date(debrief.at)) : application.day
  // Outcomes follow the posting, so one dated before this sending answered
  // an earlier attempt at it.
  const outcomes = application.outcomes.filter((o) => o.on >= since)
  const furthest = Math.max(
    -1,
    ...outcomes.map((o) => STAGES.findIndex((stage) => stage === o.event))
  )
  const reached = furthest < 0 ? null : STAGES[furthest]
  const ahead = STAGES.slice(furthest + 1)
  const newest = outcomes.at(-1)
  if (newest && isEnding(newest.event)) {
    const by = newest.event
    return {
      kind: "ended",
      since,
      by,
      on: newest.on,
      reached,
      next: [
        ...ahead.filter((o) => o !== by),
        ...(by === "rejected" ? [] : (["rejected"] as const)),
      ],
    }
  }
  const unanswered = furthest <= STAGES.indexOf("viewed")
  const silent =
    unanswered && today >= addDays(since, NO_REPLY_DAYS)
      ? (["no-reply-30d"] as const)
      : []
  return {
    kind: "waiting",
    since,
    reached,
    next: [...ahead, "rejected", ...silent],
  }
}
