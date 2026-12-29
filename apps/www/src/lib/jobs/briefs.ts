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
  JobStep,
  NextStepKind,
  StepState,
} from "@some-ui/job-desk"
import { standingBriefs, stepOf, stepState } from "@some-ui/job-desk"

import type { Application, Owed } from "./course"
import {
  applicationsOf,
  isYours,
  noticeBoard,
  openAskIds,
  standingAnswers,
} from "./course"
import type { JobEvent, JobsState } from "./model"

type Answered = JobEvent & { type: "answered" }
type Settled = JobEvent & { type: "step-settled" }

/**
 * What the mail pass settled of each step I left owed past its day, by the
 * reply's id (JOBMAIL-ACT): home records one per step, and the first stands.
 */
function settledSteps(state: JobsState): ReadonlyMap<string, Settled> {
  const settled = new Map<string, Settled>()
  for (const e of state.log) {
    if (e.type === "step-settled" && !settled.has(e.outcomeId))
      settled.set(e.outcomeId, e)
  }
  return settled
}

/** A settled event as job-desk's file, for `stepState`. */
const asStep = (e: Settled): JobStep => {
  const { type: _type, source: _source, at: _at, ...rest } = e
  return { ...rest, schema: "some-ui.job-step/1" }
}

/** Where the step of the reply `outcomeId` stands: my answer over what mail showed. */
function stateOf(
  answer: Answered | undefined,
  settled: Settled | undefined
): StepState {
  return stepState(
    answer ?? null,
    settled === undefined ? null : asStep(settled)
  )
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
  /** The company and role of a reply in the record, when no deck says; else null. */
  readonly names: Names | null
  /** Whether it was read from my mail, so letting it pass trashes its email. */
  readonly mailed: boolean
  /** What it asks and the day it came, when it's an ask in the record. */
  readonly ask: Omit<Owed, "id"> | null
}

type Names = { readonly company: string; readonly role: string | null }

/** The deck, answer and step for the reply recorded as `outcomeId`. */
export function briefView(state: JobsState, outcomeId: string): BriefView {
  const answer = standingAnswers(state.log).get(outcomeId)
  const event = state.log.find((e) => e.id === outcomeId)
  return {
    brief: standingBriefs(state.briefs).get(outcomeId) ?? null,
    answer: answer ?? null,
    step: stateOf(answer, settledSteps(state).get(outcomeId)),
    board: noticeBoard(state.log, outcomeId),
    names: namesOf(state, applicationsOf(state), outcomeId),
    mailed: event !== undefined && "source" in event && event.source === "mail",
    ask:
      (event?.type === "outcome" || event?.type === "mail-waiting") &&
      isYours(event.event)
        ? { event: event.event, on: event.on }
        : null,
  }
}

/**
 * The one kind of step the reply `outcomeId` asks, from its deck alone, or
 * null before a deck came: a card then names no kind rather than two (the
 * owner, 2026-12-10: "it's either one thing or the other").
 */
export function stepKindOf(
  state: JobsState,
  outcomeId: string
): NextStepKind | null {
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
 * The decks of the steps among `outcomes` (every reply of an application)
 * I'm going through with, by their replies' ids, the newest first, so each
 * portal stays a tap away until I say it's done: what I scheduled, or, while
 * I said nothing, what my mail showed booked (JOBMAIL-ACT). One that still
 * waits on me isn't here.
 */
export function goingBriefs(
  state: JobsState,
  outcomes: ReadonlyArray<string>
): ReadonlyArray<string> {
  const briefs = standingBriefs(state.briefs)
  const answers = standingAnswers(state.log)
  const settled = settledSteps(state)
  return outcomes
    .flatMap((id): ReadonlyArray<{ outcomeId: string; at: string }> => {
      if (!briefs.has(id)) return []
      const a = answers.get(id)
      if (a !== undefined) return goingThrough(a) ? [a] : []
      const s = settled.get(id)
      return s?.settled === "scheduled" ? [s] : []
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((g) => g.outcomeId)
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
  /**
   * The newest ask of the same application that reached the record after it
   * was booked, or null: it may move this one, and nothing here can tell.
   */
  readonly newer: string | null
}

/** The company and role a reply is about, from the record, when no deck says. */
function namesOf(
  state: JobsState,
  applications: ReadonlyArray<Application>,
  outcomeId: string
): Names | null {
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
 * done, soonest day first and those with no day after, while nothing since
 * the reply ended it (`openAskIds`). Those in `held` stay whatever came since, so a list on screen
 * holds still (HS1).
 */
export function booked(
  state: JobsState,
  held: ReadonlySet<string> = new Set()
): ReadonlyArray<Booked> {
  const open = openAskIds(state.log)
  const place = new Map(state.log.map((e, i) => [e.id, i]))
  const newerAsk = (
    bookedBy: string,
    outcomeId: string,
    fingerprint: string | null
  ): string | null => {
    const sent = state.log[place.get(outcomeId) ?? -1]?.at ?? ""
    return (
      state.log
        .slice((place.get(bookedBy) ?? 0) + 1)
        .filter(
          (e) =>
            e.type === "outcome" &&
            e.fingerprint === fingerprint &&
            open.has(e.id) &&
            Date.parse(e.at) > Date.parse(sent)
        )
        .at(-1)?.id ?? null
    )
  }
  const briefs = standingBriefs(state.briefs)
  const applications = applicationsOf(state)
  const answers = standingAnswers(state.log)
  const going = [
    ...[...answers.values()].filter(goingThrough).map((a) => ({
      outcomeId: a.outcomeId,
      id: a.id,
      on: a.answer === "scheduled" ? (a.on ?? null) : null,
    })),
    ...[...settledSteps(state).values()].flatMap((e) =>
      e.settled === "scheduled" && !answers.has(e.outcomeId)
        ? [{ outcomeId: e.outcomeId, id: e.id, on: e.on ?? null }]
        : []
    ),
  ]
  return going
    .flatMap((a): ReadonlyArray<Booked> => {
      const fingerprint = fingerprintOf(state, a.outcomeId)
      const ended = fingerprint !== null && !open.has(a.outcomeId)
      if (ended && !held.has(a.outcomeId)) return []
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
          newer: newerAsk(a.id, a.outcomeId, fingerprint),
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
