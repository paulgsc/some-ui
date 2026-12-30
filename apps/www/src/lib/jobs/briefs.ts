/**
 * The deck a reply that asks me a next step has (JOBMAIL-STEP, #3789), and
 * what I did about it. Pure: the screens read it from the record.
 *
 * The mail pass writes one deck per reply, for that reply's step, so a deck
 * is found by the reply's own id. Of several versions, the highest `-rN`
 * stands (`standingBriefs`), whatever order home served them in.
 */
import { addDays, dayOf } from "@some-ui/core-utils"
import type {
  Applied,
  Appointment,
  Board,
  JobBrief,
  NextStepKind,
  OwnTime,
  Request,
  Settlement,
  StepState,
  When,
} from "@some-ui/job-desk"
import {
  appliedOf,
  byOwnTime,
  movedOn,
  ownDay,
  ownTime,
  pacificDay,
  requestOf,
  settledIn,
  standingBriefs,
  stepOf,
  stepState,
} from "@some-ui/job-desk"

import { BRIEF_WORDS } from "./brief-words"
import type { Answered, Application, Owed } from "./course"
import {
  applicationsOf,
  isYours,
  noticeBoard,
  openAskIds,
  asksSent,
  replacedAsks,
  standingAnswers,
} from "./course"
import type { JobEvent, JobsState } from "./model"
import { byRecorded, debriefOf } from "./standing"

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
  /** The company and role of a reply, as the record has them; null for one it lacks. */
  readonly names: Names | null
  /** Whether it is a reply that matched no job here (C1942). */
  readonly unmatched: boolean
  /** Whether it was read from my mail, so letting it pass trashes its email. */
  readonly mailed: boolean
  /** Its application's fingerprint, or null when it matched none. */
  readonly job: string | null
  /** The application as it was when I sent it, or null when it matched none. */
  readonly applied: Omit<Applied, "card"> | null
  /** What my mail says of its appointment that my answer doesn't, or null. */
  readonly beside: Beside | null
  /** The appointment my mail has booked, while I'm going through with it. */
  readonly appointment: Appointment | null
  /**
   * That it takes the place of an earlier ask of theirs, as its email says,
   * and the time that one was set for, when the record has it; else null.
   */
  readonly insteadOf: { readonly at: When | null } | null
  /** The later ask that took its place, or null while it stands. */
  readonly replacedBy: string | null
  /** What it asks and the day it came; null once it was taken back or its job ended (`openAskIds`). */
  readonly ask: Omit<Owed, "id"> | null
}

/** Whether the event `id` was read from my mail, not recorded by me. */
function isFromMail(state: JobsState, id: string): boolean {
  return state.log.some(
    (e) => e.id === id && "source" in e && e.source === "mail"
  )
}

/** Whether a deck's saved application holds anything at all. */
const holdsAny = ({ on, board, location, pay, saved }: Applied): boolean =>
  saved.length > 0 || [on, board, location, pay].some((part) => part !== null)

/**
 * What was kept of the application the reply `outcomeId` answers: what its
 * deck saved, else what the record itself has, never what was looked up
 * since. Of a posting applied to more than once, the last sent by the day of
 * the reply; null when none was.
 */
function appliedAt(state: JobsState, outcomeId: string): BriefView["applied"] {
  const brief = standingBriefs(state.briefs).get(outcomeId)
  const saved = brief === undefined ? null : appliedOf(brief)
  if (saved !== null && holdsAny(saved)) return saved
  const event = state.log.find((e) => e.id === outcomeId)
  if (event?.type !== "outcome") return null
  const { fingerprint, on: asked } = event
  const mailed = byRecorded(state.log)
    .flatMap((e) =>
      e.type === "applied" && e.fingerprint === fingerprint && e.on <= asked
        ? [e]
        : []
    )
    .at(-1)
  const sent = applicationsOf(state)
    .flatMap((a) => {
      if (a.via !== "pick" || a.fingerprint !== fingerprint) return []
      const debrief = debriefOf(state, a.day, a.pick.id)
      const on =
        debrief?.result === "submitted"
          ? dayOf(new Date(debrief.at))
          : mailed !== undefined && mailed.on >= a.day
            ? mailed.on
            : null
      return on === null || on > asked ? [] : [{ on, pick: a.pick, day: a.day }]
    })
    .sort((a, b) => a.on.localeCompare(b.on))
    .at(-1)
  if (sent === undefined) {
    return mailed === undefined
      ? null
      : {
          on: mailed.on,
          board: mailed.board,
          location: mailed.location,
          pay: null,
          saved: [],
        }
  }
  const { location, compensation } = sent.pick.posting
  return {
    on: sent.on,
    board: mailed !== undefined && mailed.on >= sent.day ? mailed.board : null,
    location,
    pay: compensation,
    saved: [sent.pick.wants],
  }
}

type Names = { readonly company: string; readonly role: string | null }

/**
 * Whether the ask `outcomeId` takes an earlier one's place, and the time that
 * had.
 *
 * JT5 (promise, Change-Kind: defect, #4640):
 * - Claim: an ask that takes an earlier one's place says so at its head, with
 *   the time that one had where the record has it, and never says a time is
 *   off that still stands.
 * - Family: what the record has of the earlier ask: nothing, no time, one my
 *   mail booked, a day I said, one its deck set, more than one; one of
 *   another job; and one booked before the later came, or since.
 * - Proof: `__tests__/concerns.test.ts`, "JT5".
 */
function insteadOf(
  state: JobsState,
  outcomeId: string
): BriefView["insteadOf"] {
  const briefs = standingBriefs(state.briefs)
  const requestFor = (id: string): Request | null => {
    const brief = briefs.get(id)
    return brief === undefined ? null : requestOf(brief)
  }
  const over = overAsks(state)
  const earlier = new Set(
    [...replacedAsks(state)].flatMap(([old, now]) =>
      now === outcomeId && over.has(old) ? [old] : []
    )
  )
  if (earlier.size === 0) {
    // One this record never had is still what the email says. One it has, and
    // that isn't over, is another job's or was booked since: it stands.
    const named = requestFor(outcomeId)?.replaces ?? null
    return named === null || state.log.some((e) => e.id === named)
      ? null
      : { at: null }
  }
  const settled = settledSteps(state)
  const answers = standingAnswers(state.log)
  const at = byRecorded(state.log).flatMap((e): ReadonlyArray<When> => {
    if (!earlier.has(e.id)) return []
    const answer = answers.get(e.id)
    const mine = answer?.answer === "scheduled" ? answer.on : undefined
    const happens = requestFor(e.id)?.happens ?? null
    // My mail has its time too; I say a day alone.
    const when =
      appointmentOf(settled.get(e.id))?.at ??
      (mine === undefined
        ? happens?.is === "set"
          ? happens.at
          : null
        : { day: mine, time: null, until: null, zone: null })
    return when === null ? [] : [when]
  })
  return { at: at.at(-1) ?? null }
}

/** The deck, answer and step for the reply recorded as `outcomeId`. */
export function briefView(state: JobsState, outcomeId: string): BriefView {
  const answer = standingAnswers(state.log).get(outcomeId)
  const settled = settledSteps(state).get(outcomeId)
  const event = state.log.find((e) => e.id === outcomeId)
  const open =
    event?.type === "mail-waiting" ||
    (event?.type === "outcome" && openAskIds(state.log).has(outcomeId))
  return {
    brief: standingBriefs(state.briefs).get(outcomeId) ?? null,
    answer: answer ?? null,
    step: stateOf(answer, settled),
    beside: besideOf(answer, settled),
    appointment:
      answer === undefined || goingThrough(answer)
        ? appointmentOf(settled)
        : null,
    board: noticeBoard(state.log, outcomeId),
    names: namesOf(state, applicationsOf(state), outcomeId),
    unmatched: event?.type === "mail-waiting",
    mailed: isFromMail(state, outcomeId),
    job: fingerprintOf(state, outcomeId),
    applied: appliedAt(state, outcomeId),
    insteadOf: insteadOf(state, outcomeId),
    replacedBy: replacedAsks(state).get(outcomeId) ?? null,
    ask:
      open && isYours(event.event)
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
export const goingThrough = (
  a: Answered
): a is Answered & { answer: "scheduled" | "go" } =>
  a.answer === "scheduled" || a.answer === "go"

/**
 * The asks a later one took the place of and that are over (`movedOn`): what I
 * or my mail booked of one after the later came still stands.
 */
export const overAsks = (state: JobsState): ReadonlySet<string> =>
  movedOn(
    replacedAsks(state),
    asksSent(state.log),
    standingAnswers(state.log),
    state.log.flatMap((e) => settlementOf(e) ?? [])
  )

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
  const over = overAsks(state)
  return outcomes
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
    .filter((g) => !over.has(g.outcomeId))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((g) => g.outcomeId)
}

/** A step I'm going through with, for Today's "Coming up". */
export type Booked = {
  readonly outcomeId: string
  /** The company, and the role when known, from the deck or the record; null for a job no longer listed. */
  readonly company: string | null
  readonly role: string | null
  /** What kind of step, when a deck says. */
  readonly kind: NextStepKind | null
  /** The day I set, or with none of mine the one my mail has. */
  readonly on: string | null
  /**
   * Where it stands today: ahead (with no day too), its day passed with
   * nothing said of how it went, or called off, which is said for a week.
   */
  readonly standing: "ahead" | "passed" | "called-off"
  /** What my mail has of the appointment, whether or not it agrees with me. */
  readonly appointment: Appointment | null
  /** What my mail says otherwise than my answer, which stands (`besideOf`). */
  readonly beside: Beside | null
  /**
   * The newest ask of the same application that was sent, or reached this
   * phone, after it was booked, or null: it may move this one, and nothing
   * here can tell. One sent before the booking and heard of after is known
   * only to the phone that heard it so: another reads home's own order.
   */
  readonly newer: string | null
}

/** What my mail has that my answer doesn't: it is off, done, or for another day. */
export type Beside =
  | { readonly says: "called-off" | "done" }
  | { readonly says: "moved"; readonly to: When }

/**
 * The appointment my mail has booked, whichever of its files says so: a
 * settlement has its day alone. Null when mail has none, or it is off.
 */
function appointmentOf(e: Settlement | undefined): Appointment | null {
  if (e === undefined) return null
  if (e.schema === "some-ui.job-booking/1")
    return e.says === "booked" ? e.appointment : null
  const at =
    e.settled === "scheduled" && e.on !== undefined
      ? { day: e.on, time: null, until: null, zone: null }
      : null
  return at === null ? null : { at, mode: null, join: null, place: null }
}

/**
 * Of a step I said I scheduled, what mail says otherwise, or null: it goes by
 * the day, whichever came first, and a day where I gave none is no other.
 */
function besideOf(
  answer: Answered | undefined,
  settled: Settlement | undefined
): Beside | null {
  if (answer === undefined || !goingThrough(answer)) return null
  const { state } = stepState(null, settled ?? null)
  if (state === "cancelled") return { says: "called-off" }
  if (state === "done") return { says: "done" }
  const to = appointmentOf(settled)?.at ?? null
  const mine = answer.answer === "scheduled" ? answer.on : undefined
  return to === null || mine === undefined || ownDay(to) === mine
    ? null
    : { says: "moved", to }
}

/** When a row comes in a list (JT4): as my mail has it, else on the day I said, and last with none. */
const timeOfRow = ({ on, appointment }: Booked): OwnTime =>
  appointment?.at
    ? ownTime(appointment.at)
    : { day: on ?? "9999", minutes: null }

/** Policy (JC4): how long a called-off step is said, in days. */
const CALLED_OFF_DAYS = 7

/**
 * The company and role the reply `outcomeId` is about, the same wherever it
 * shows: its deck's, and what that lacks from the record (`recordNames`).
 */
export function namesOf(
  state: JobsState,
  applications: ReadonlyArray<Application>,
  outcomeId: string
): Names | null {
  const brief = standingBriefs(state.briefs).get(outcomeId)
  const names = recordNames(state, applications, outcomeId)
  return brief === undefined
    ? names
    : { company: brief.company, role: brief.role ?? names?.role ?? null }
}

/**
 * The company and role a reply is about, from the record alone: its
 * application's, else its pick's, listed or not, else as its fingerprint has
 * them (`company|title|location`, `-` for one with no letters), so a job no
 * longer here has a name.
 */
function recordNames(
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
  if (application !== undefined)
    return { company: application.company, role: application.title }
  const posting = state.digests
    .flatMap((d) => d.picks)
    .find((p) => p.fingerprint === event.fingerprint)?.posting
  if (posting !== undefined)
    return { company: posting.company, role: posting.title }
  const [company = "", role = ""] = event.fingerprint
    .split("|")
    .map((part) => (part === "-" ? "" : part))
  return {
    company: company === "" ? BRIEF_WORDS.noName : company,
    role: role === "" ? null : role,
  }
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
 * the reply ended it (`openAskIds`). One my mail says is off, and that I
 * said nothing of, is said for a week (`CALLED_OFF_DAYS`), so none goes
 * without a word.
 */
export function booked(state: JobsState, today: string): ReadonlyArray<Booked> {
  const open = openAskIds(state.log)
  const place = new Map(state.log.map((e, i) => [e.id, i]))
  const newerAsk = (
    bookedBy: string,
    outcomeId: string,
    fingerprint: string | null
  ): string | null => {
    const placed = place.get(bookedBy) ?? 0
    const at = (i: number | undefined): number =>
      Date.parse(state.log[i ?? -1]?.at ?? "")
    return (
      byRecorded(
        state.log.filter(
          (e, i) =>
            e.type === "outcome" &&
            e.fingerprint === fingerprint &&
            open.has(e.id) &&
            at(i) > at(place.get(outcomeId)) &&
            (at(i) > at(placed) || i > placed)
        )
      ).at(-1)?.id ?? null
    )
  }
  const briefs = standingBriefs(state.briefs)
  const applications = applicationsOf(state)
  const answers = standingAnswers(state.log)
  const settled = settledSteps(state)
  const over = overAsks(state)
  const mailedDay = (e: Settlement | undefined): string | null => {
    const step = stepState(null, e ?? null)
    return step.state === "scheduled" ? step.on : null
  }
  const going = [
    ...[...answers.values()].filter(goingThrough).map((a) => ({
      outcomeId: a.outcomeId,
      id: a.id,
      // With no day of mine, the one my mail has since.
      on:
        (a.answer === "scheduled" ? a.on : undefined) ??
        mailedDay(settled.get(a.outcomeId)),
    })),
    ...[...settled.values()].flatMap((e) => {
      const step = stepState(null, e)
      if (answers.has(e.outcomeId)) return []
      const isOff =
        e.schema === "some-ui.job-booking/1" &&
        step.state === "cancelled" &&
        pacificDay(new Date(e.sent)) >= addDays(today, -CALLED_OFF_DAYS)
      return step.state === "scheduled" || isOff
        ? [
            {
              outcomeId: e.outcomeId,
              id: e.id,
              on: step.state === "scheduled" ? step.on : null,
            },
          ]
        : []
    }),
  ]
  return going
    .flatMap((a): ReadonlyArray<Booked> => {
      const fingerprint = fingerprintOf(state, a.outcomeId)
      const ended = fingerprint !== null && !open.has(a.outcomeId)
      // One moved to a time to choose again is that ask now.
      if (ended || over.has(a.outcomeId)) return []
      const brief = briefs.get(a.outcomeId) ?? null
      const names = namesOf(state, applications, a.outcomeId)
      const mail = settled.get(a.outcomeId)
      const beside = besideOf(answers.get(a.outcomeId), mail)
      // Mine and the one mail has: only past both is its day gone by.
      const days = [
        ...(a.on === null ? [] : [a.on]),
        ...(beside?.says === "moved" ? [ownDay(beside.to)] : []),
      ]
      const isOff =
        stepState(answers.get(a.outcomeId) ?? null, mail ?? null).state ===
        "cancelled"
      return [
        {
          outcomeId: a.outcomeId,
          company: names?.company ?? null,
          role: names?.role ?? null,
          standing: isOff
            ? "called-off"
            : days.length > 0 && days.every((day) => day < today)
              ? "passed"
              : "ahead",
          appointment: appointmentOf(mail),
          beside,
          kind: brief === null ? null : stepOf(brief).kind,
          on: a.on,
          newer: newerAsk(a.id, a.outcomeId, fingerprint),
        },
      ]
    })
    .sort(
      (a, b) =>
        byOwnTime(timeOfRow(a), timeOfRow(b)) ||
        a.outcomeId.localeCompare(b.outcomeId)
    )
}

/** Whether a booked step is a call or an interview: by its deck, else by what was asked or how they meet. */
export function isMeeting(
  state: JobsState,
  { outcomeId, kind, appointment }: Booked
): boolean {
  if (kind !== null) return kind === "phone-screen" || kind === "interview"
  return (
    (appointment !== null &&
      (appointment.mode !== null || appointment.join !== null)) ||
    state.log.some(
      (e) =>
        e.id === outcomeId &&
        (e.type === "outcome" || e.type === "mail-waiting") &&
        e.event === "interview"
    )
  )
}
