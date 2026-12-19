/**
 * Where a pick stands, read off the Jobs log (`./model`): its decision, its
 * progress through the five steps, whether it lapsed, and what its latest
 * attempt holds (a debrief, its fit notes, the minutes it was open). Each is
 * a walk of the log and changes nothing. A pick left untouched for
 * `LAPSE_DAYS` days lapses (`standingOf`): it no longer holds a slot, and
 * nothing is recorded, since the lapse follows from the digest's day alone.
 */
import type { DECISIONS, Pick } from "@some-ui/job-desk"
import { hasLapsed, lapsesOn } from "@some-ui/job-desk"

import type { DebriefResult, JobEvent, JobsState, PickRef } from "./model"

/** The event types that decide a pick: the latest one stands. */
export const DECIDED: ReadonlySet<string> = new Set([
  "taken",
  "passed",
  "archived",
])

/**
 * `events` in the order they were recorded (`at`, as instants), the same on
 * every phone (TP1, #4048), whichever order each phone's log took them in,
 * since a read lays another phone's events after its own. A new array: the
 * log stays as it was kept. Stable, so two recorded in one instant keep the
 * log's order (on two phones, a tie to the millisecond may read in either
 * order); and a phone whose clock stepped back reads a later step as the
 * earlier, as home orders them (`at`, then arrival).
 */
export function byRecorded<E extends { readonly at: string }>(
  events: ReadonlyArray<E>
): Array<E> {
  return [...events].sort(recordedOrder)
}

/**
 * A total order on when each was recorded: instants first, by time; an `at`
 * that reads as none after them, by its text, so one odd stamp never makes
 * the order depend on the log's.
 */
function recordedOrder(
  a: { readonly at: string },
  b: { readonly at: string }
): number {
  const x = Date.parse(a.at)
  const y = Date.parse(b.at)
  const xOdd = Number.isNaN(x)
  const yOdd = Number.isNaN(y)
  if (xOdd || yOdd) {
    if (xOdd !== yOdd) return xOdd ? 1 : -1
    return a.at === b.at ? 0 : a.at < b.at ? -1 : 1
  }
  return x - y
}

/** A pick's steps in the order they were recorded (`byRecorded`). */
export function pickEvents(
  log: ReadonlyArray<JobEvent>,
  day: string,
  pickId: string
): ReadonlyArray<JobEvent & PickRef> {
  return byRecorded(
    log.filter(
      (e): e is JobEvent & PickRef =>
        "pickId" in e && e.day === day && e.pickId === pickId
    )
  )
}

/**
 * An event that is a step on a pick: every one naming a pick but a reading,
 * which moves nothing, goes out in no file and keeps no digest.
 */
export function isPickStep(e: JobEvent): e is JobEvent & PickRef {
  return "pickId" in e && e.type !== "read"
}

export type Decision = Exclude<(typeof DECISIONS)[number], "untouched">

/** The latest decision on a pick, or null while there is none. */
export function decisionOf(
  state: JobsState,
  day: string,
  pickId: string
): Decision | null {
  const decided = pickEvents(state.log, day, pickId).filter((e) =>
    DECIDED.has(e.type)
  )
  const last = decided.at(-1)
  return last?.type === "taken" ||
    last?.type === "passed" ||
    last?.type === "archived"
    ? last.type
    : null
}

/**
 * The picks of every kept digest still open on the phone on Pacific day
 * `today`: no decision for fewer than `LAPSE_DAYS` days, or taken with no
 * debrief. The morning run counts the same rule over what was shared
 * (`queueOf`), so until a share arrives it may count more, or lapse a pick
 * the phone has decided.
 */
export function openOf(
  state: JobsState,
  today: string
): ReadonlyArray<{ day: string; pick: Pick }> {
  return picksStanding(state, today, "open")
}

/** The picks of every kept digest whose standing on `today` is `kind`. */
export function picksStanding(
  state: JobsState,
  today: string,
  kind: Standing["kind"]
): ReadonlyArray<{ day: string; pick: Pick }> {
  return state.digests.flatMap((d) =>
    d.picks
      .filter((p) => standingOf(state, d.day, p.id, today).kind === kind)
      .map((pick) => ({ day: d.day, pick }))
  )
}

/** The five steps: Review, Decide, Résumé, Apply, Debrief. */
export type Progress =
  | { kind: "open"; step: 0 | 1 | 2 | 3 | 4 }
  | { kind: "passed" }
  | { kind: "archived" }
  | { kind: "done"; result: DebriefResult }

/**
 * Where a pick stands on Pacific day `today`: its progress, or lapsed (and
 * since when) once it waited `LAPSE_DAYS` days with no decision. A decision
 * made after that replaces the lapse.
 */
export type Standing = Progress | { kind: "lapsed"; on: string }

export function standingOf(
  state: JobsState,
  day: string,
  pickId: string,
  today: string
): Standing {
  const progress = progressOf(state, day, pickId)
  const untouched = progress.kind === "open" && progress.step === 0
  return untouched && hasLapsed(day, today)
    ? { kind: "lapsed", on: lapsesOn(day) }
    : progress
}

export function progressOf(
  state: JobsState,
  day: string,
  pickId: string
): Progress {
  const events = pickEvents(state.log, day, pickId)
  const decision = decisionOf(state, day, pickId)
  if (decision === "passed") return { kind: "passed" }
  if (decision === "archived") return { kind: "archived" }
  if (decision === null) return { kind: "open", step: 0 }
  const after = sinceTaken(events)
  const debrief = debriefOf(state, day, pickId)
  if (debrief) return { kind: "done", result: debrief.result }
  if (after.some((e) => e.type === "apply-opened"))
    return { kind: "open", step: 4 }
  if (after.some((e) => e.type === "resume-ready"))
    return { kind: "open", step: 3 }
  return { kind: "open", step: 2 }
}

/** A pick's events from its latest "taken" on: the attempt under way. */
function sinceTaken(
  events: ReadonlyArray<JobEvent & PickRef>
): ReadonlyArray<JobEvent & PickRef> {
  const taken = events.map((e) => e.type).lastIndexOf("taken")
  return taken < 0 ? [] : events.slice(taken)
}

/** Whether a pick was read on local day `on`: a read counts once a day. */
export function readOn(
  state: JobsState,
  day: string,
  pickId: string,
  on: string,
  dayOf: (at: Date) => string
): boolean {
  return pickEvents(state.log, day, pickId).some(
    (e) => e.type === "read" && dayOf(new Date(e.at)) === on
  )
}

/** The debrief of a pick's latest attempt, if it has one. */
export function debriefOf(
  state: JobsState,
  day: string,
  pickId: string
): (JobEvent & { type: "debrief" }) | null {
  const debrief = sinceTaken(pickEvents(state.log, day, pickId))
    .filter((e) => e.type === "debrief")
    .at(-1)
  return debrief?.type === "debrief" ? debrief : null
}

/** The fit notes recorded on a pick, oldest first. */
export function fitNotesOf(
  state: JobsState,
  day: string,
  pickId: string
): ReadonlyArray<JobEvent & { type: "fit-note" }> {
  return pickEvents(state.log, day, pickId).flatMap((e) =>
    e.type === "fit-note" ? [e] : []
  )
}

/** The longest the debrief offers as how long an application took (JB1). */
const TIMED_UP_TO_MINUTES = 120

/** Opens of a posting closer together than this are one sitting (JB1). */
const SITTING_GAP_MINUTES = 30

/**
 * The whole minutes the debrief offers as how long the application took:
 * since the first open of the posting in the latest sitting, so a lost tab
 * reopened still counts from the start. Null when it never opened since the
 * pick was taken, or that sitting began longer ago than
 * `TIMED_UP_TO_MINUTES`, which more likely means I left and came back.
 */
export function timedMinutes(
  state: JobsState,
  day: string,
  pickId: string,
  now: Date
): number | null {
  const opens = sinceTaken(pickEvents(state.log, day, pickId))
    .filter((e) => e.type === "apply-opened")
    .map((e) => Date.parse(e.at))
  const gap = SITTING_GAP_MINUTES * 60_000
  let start = opens.at(-1)
  if (start === undefined) return null
  for (const at of opens.slice(0, -1).reverse()) {
    if (start - at > gap) break
    start = at
  }
  const minutes = Math.max(1, Math.round((now.getTime() - start) / 60_000))
  return minutes <= TIMED_UP_TO_MINUTES ? minutes : null
}
