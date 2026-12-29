/**
 * The deck a reply that asks me a next step has (JOBMAIL-STEP, #3789), and
 * what I did about it. Pure: the screens read it from the record.
 *
 * The mail pass writes one deck per reply, for that reply's step, so a deck
 * is found by the reply's own id. Of several versions, the highest `-rN`
 * stands (`standingBriefs`), whatever order home served them in.
 */
import type {
  Board,
  JobBrief,
  NextStepKind,
  Settlement,
  StepState,
} from "@some-ui/job-desk"
import { settledIn, standingBriefs, stepOf, stepState } from "@some-ui/job-desk"

import type { Application } from "./course"
import {
  applicationsOf,
  noticeBoard,
  standingAnswers,
  standingOutcomes,
} from "./course"
import type { JobEvent, JobsState } from "./model"

type Answered = JobEvent & { type: "answered" }

/** What stands of each step mail speaks of, by the reply's id (`settledIn`). */
const settledSteps = (state: JobsState): ReadonlyMap<string, Settlement> =>
  settledIn(state.log.flatMap((e) => settlementOf(e) ?? []))

/** An event home recorded of a step from mail, as job-desk's file; null for any other. */
function settlementOf(e: JobEvent): Settlement | null {
  if (e.type === "step-settled") {
    const { type: _type, source: _source, at: _at, ...rest } = e
    return { ...rest, schema: "some-ui.job-step/1" }
  }
  if (e.type === "step-booking") {
    const { type: _type, source: _source, at: sent, ...rest } = e
    return { ...rest, sent, schema: "some-ui.job-booking/1" }
  }
  return null
}

/** Where the step of the reply `outcomeId` stands: my answer over what mail showed. */
function stateOf(
  answer: Answered | undefined,
  settled: Settlement | undefined
): StepState {
  return stepState(answer ?? null, settled ?? null)
}

/**
 * A reply's deck, my standing answer to it, where its step stands, and the
 * board whose message notice it is, if it is one (C2235).
 */
export type BriefView = {
  readonly brief: JobBrief | null
  readonly answer: Answered | null
  readonly step: StepState
  readonly board: Board | null
}

/** The deck, answer and step for the reply recorded as `outcomeId`. */
export function briefView(state: JobsState, outcomeId: string): BriefView {
  const answer = standingAnswers(state.log).get(outcomeId)
  return {
    brief: standingBriefs(state.briefs).get(outcomeId) ?? null,
    answer: answer ?? null,
    step: stateOf(answer, settledSteps(state).get(outcomeId)),
    board: noticeBoard(state.log, outcomeId),
  }
}

/**
 * The one kind of step the reply `outcomeId` asks, from its deck alone, or
 * null before a deck came: a card then names no kind rather than two (the
 * owner, 2026-12-10: "it's either one thing or the other").
 */
export function stepKindOf(
  state: JobsState,
  outcomeId: string | null
): NextStepKind | null {
  if (outcomeId === null) return null
  const brief = standingBriefs(state.briefs).get(outcomeId)
  return brief === undefined ? null : stepOf(brief).kind
}

/**
 * Whether an answer means I'm going through with the step and haven't said
 * it's done: scheduled, or a retired go, read as going through with no day.
 */
const goingThrough = (
  a: Answered
): a is Answered & { answer: "scheduled" | "go" } =>
  a.answer === "scheduled" || a.answer === "go"

/**
 * Which deck a card on Jobs leads to, by its reply's id, among `outcomes`
 * (every reply of an application, or a lone reply): the one that waits on
 * me (`owed`) when its deck has come, else the newest I'm going through
 * with, so the portal stays a tap away until I say it's done. Null when
 * neither has a deck.
 */
export function briefLink(
  state: JobsState,
  outcomes: ReadonlyArray<string>,
  owed: string | null
): string | null {
  const briefs = standingBriefs(state.briefs)
  if (owed !== null && briefs.has(owed)) return owed
  const answers = standingAnswers(state.log)
  const settled = settledSteps(state)
  // Going through: what I scheduled, or, while I said nothing, what my
  // mail showed booked (JOBMAIL-ACT), the newest first.
  const going = outcomes
    .flatMap((id): ReadonlyArray<{ outcomeId: string; at: string }> => {
      if (!briefs.has(id)) return []
      const a = answers.get(id)
      if (a !== undefined) return goingThrough(a) ? [a] : []
      const s = settled.get(id)
      return s !== undefined && stepState(null, s).state === "scheduled"
        ? state.log.flatMap((e) =>
            e.id === s.id ? [{ outcomeId: id, at: e.at }] : []
          )
        : []
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .at(0)
  return going?.outcomeId ?? null
}

/** A step I'm going through with, for Today's "Coming up". */
export type Booked = {
  readonly outcomeId: string
  /** The company, and the role when known, from the deck or the record. */
  readonly company: string
  readonly role: string | null
  /** What kind of step, when a deck says. */
  readonly kind: NextStepKind | null
  /** The day I set, when I set one. */
  readonly on: string | null
  /** Whether a deck came, to open again for its portal. */
  readonly brief: boolean
}

/** The company and role a reply is about, from the record, when no deck says. */
function namesOf(
  state: JobsState,
  applications: ReadonlyArray<Application>,
  outcomeId: string
): { company: string; role: string | null } | null {
  const event = state.log.find((e) => e.id === outcomeId)
  if (event?.type === "mail-waiting")
    return { company: event.company, role: null }
  if (event?.type !== "outcome") return null
  const application = applications.find(
    (a) => a.fingerprint === event.fingerprint
  )
  return application === undefined
    ? null
    : { company: application.company, role: application.title }
}

/** The application a reply answers, by fingerprint; null for a reply no application was matched to. */
function fingerprintOf(state: JobsState, outcomeId: string): string | null {
  const event = state.log.find((e) => e.id === outcomeId)
  return event?.type === "outcome" ? event.fingerprint : null
}

/**
 * Every step I scheduled (or said go to, before that was retired), or my
 * mail showed booked while I said nothing (JOBMAIL-ACT), and haven't said is
 * done, soonest day first and those with no day after, while
 * no other outcome of its application reached the record after the answer
 * (a later reply moves it on, or ends it); those in `held` stay whatever
 * came since, so a list on screen holds still (HS1). By place in the log,
 * not by date: an outcome read from mail is dated when it was sent, which
 * can be before the answer it follows.
 */
export function booked(
  state: JobsState,
  held: ReadonlySet<string> = new Set()
): ReadonlyArray<Booked> {
  const standing = standingOutcomes(state.log)
  const place = new Map(state.log.map((e, i) => [e.id, i]))
  const briefs = standingBriefs(state.briefs)
  const applications = applicationsOf(state)
  const answers = standingAnswers(state.log)
  const going = [
    ...[...answers.values()].filter(goingThrough).map((a) => ({
      outcomeId: a.outcomeId,
      id: a.id,
      on: a.answer === "scheduled" ? (a.on ?? null) : null,
    })),
    ...[...settledSteps(state).values()].flatMap((e) => {
      const step = stepState(null, e)
      return step.state === "scheduled" && !answers.has(e.outcomeId)
        ? [{ outcomeId: e.outcomeId, id: e.id, on: step.on }]
        : []
    }),
  ]
  return going
    .flatMap((a): ReadonlyArray<Booked> => {
      const fingerprint = fingerprintOf(state, a.outcomeId)
      const answeredAt = place.get(a.id) ?? 0
      const since = standing.some(
        (o) =>
          fingerprint !== null &&
          o.fingerprint === fingerprint &&
          o.id !== a.outcomeId &&
          (place.get(o.id) ?? 0) > answeredAt
      )
      if (since && !held.has(a.outcomeId)) return []
      const brief = briefs.get(a.outcomeId) ?? null
      const names =
        brief === null
          ? namesOf(state, applications, a.outcomeId)
          : { company: brief.company, role: brief.role }
      if (names === null) return []
      return [
        {
          outcomeId: a.outcomeId,
          ...names,
          kind: brief === null ? null : stepOf(brief).kind,
          on: a.on,
          brief: brief !== null,
        },
      ]
    })
    .sort((a, b) =>
      a.on === b.on
        ? a.outcomeId < b.outcomeId
          ? -1
          : 1
        : a.on === null
          ? 1
          : b.on === null
            ? -1
            : a.on < b.on
              ? -1
              : 1
    )
}
