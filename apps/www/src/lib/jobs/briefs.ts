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
  answerOn,
  appliedOf,
  byOwnTime,
  movedOn,
  ownDay,
  ownTime,
  pacificDay,
  requestOf,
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
  standingOutcomes,
  withoutSlippedPlans,
} from "./course"
import {
  CALLED_OFF_DAYS,
  hasPassed,
  isCalledOff,
  lastDay,
  setDayFor,
  settledSteps,
  settlementOf,
} from "./last-day"
import type { JobsState, Outcome } from "./model"
import { byRecorded, debriefOf } from "./standing"

/**
 * My standing answers as they read on `today`: a done I gave before the day
 * its step is set for is still ahead till then (JT9, `answerOn`), but for one
 * a later request took the place of. Where they called the step off after
 * it, and before its day, what they say stands, so it doesn't go without a
 * word. A plan of mine that slipped is none (`withoutSlippedPlans`). Worked
 * out once a state and day, since every application asks.
 */
export function answersOn(
  record: JobsState,
  today: string
): ReadonlyMap<string, Answered> {
  const state = withoutSlippedPlans(record, today)
  const known = readOn.get(state)
  if (known?.today === today) return known.answers
  const over = overAsks(state)
  const settled = settledSteps(state)
  const answers = new Map(
    [...standingAnswers(state.log)].flatMap(
      ([id, answer]): ReadonlyArray<[string, Answered]> => {
        if (answer.answer !== "done" || over.has(id)) return [[id, answer]]
        const mail = settled.get(id)
        if (
          mail?.schema === "some-ui.job-booking/1" &&
          mail.says === "cancelled"
        ) {
          // They may say it twice: by the day it had before the first.
          const offs = byRecorded(
            state.log.filter(
              (e) =>
                e.type === "step-booking" &&
                e.outcomeId === id &&
                e.says === "cancelled" &&
                Date.parse(e.at) > Date.parse(answer.at)
            )
          )
          const first = offs.at(0)
          if (first === undefined) return [[id, answer]]
          const day = setDayFor(
            state,
            id,
            offs.map((e) => e.id)
          )
          const then = pacificDay(new Date(first.at))
          return answerOn(answer, day, then) === answer ? [[id, answer]] : []
        }
        const read = answerOn(answer, setDayFor(state, id), today)
        return [[id, read === answer ? answer : { ...read, type: "answered" }]]
      }
    )
  )
  readOn.set(state, { today, answers })
  return answers
}

const readOn = new WeakMap<
  JobsState,
  { readonly today: string; readonly answers: ReadonlyMap<string, Answered> }
>()

/** The day a step is set for, while it is to come and nothing took its place (JT9), else null. */
function aheadOn(
  state: JobsState,
  outcomeId: string,
  today: string
): string | null {
  const day = setDayFor(state, outcomeId)
  return day !== null && day > today && !overAsks(state).has(outcomeId)
    ? day
    : null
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
  /** The day it is set for, when that is still to come (JT9), else null. */
  readonly aheadOn: string | null
  readonly board: Board | null
  /** The company and role of a reply, as the record has them; null for one it lacks. */
  readonly names: Names | null
  /** Whether it is a reply that matched no job here (C1942). */
  readonly unmatched: boolean
  /** The day they wrote it, when it was read from my mail. */
  readonly wrote: string | null
  /** Its application's fingerprint, or null when it matched none. */
  readonly job: string | null
  /** The application as it was when I sent it, or null when it matched none. */
  readonly applied: Omit<Applied, "card"> | null
  /** What my mail says of its appointment that my answer doesn't, or null. */
  readonly beside: Beside | null
  /** The appointment my mail has booked, while I'm going through with it. */
  readonly appointment: Appointment | null
  /**
   * That it takes the place of an earlier ask of theirs, as its email says
   * (else null): the time that one was set for and isn't now, when the record
   * has it, and `how`: they moved it, wrote again of the same kind of step,
   * or ask another kind.
   */
  readonly insteadOf: {
    readonly how: "moved" | "again" | "other"
    readonly at: When | null
  } | null
  /** The later ask that took its place, or null while it stands. */
  readonly replacedBy: string | null
  /** What it asks and the day it came; null once it was taken back or its job ended (`openAskIds`). */
  readonly ask: Omit<Owed, "id"> | null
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
 * What the ask `outcomeId` takes the place of, by its email's own word
 * (`replaces`), or null.
 *
 * JT5 (promise, Change-Kind: defect, #4640):
 * - Claim: an ask that takes an earlier one's place says so at its head, with
 *   the time that one had where the record has it, and never says a time is
 *   off that still stands.
 * - Family: what the record has of the earlier ask: nothing, no time, one my
 *   mail booked, a day I said, one its deck set, times it only offered, done;
 *   its kind; one of another job; one booked before the later came, or since;
 *   one that itself took another's place; two asks that both take its place;
 *   and a new time that is the old one.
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
  const request = requestFor(outcomeId)
  const named = request?.replaces ?? null
  if (request === null || named === null) return null
  const event = state.log
    .flatMap((e) =>
      e.id === named && (e.type === "outcome" || e.type === "mail-waiting")
        ? [e.event]
        : []
    )
    .at(0)
  // One this record never had is still what the email says.
  if (event === undefined) return { how: "again", at: null }
  // One booked since stands, and so does one of another job: the deck named
  // the wrong one.
  const over = overAsks(state)
  const [job, other] = [
    fingerprintOf(state, outcomeId),
    fingerprintOf(state, named),
  ]
  if (!over.has(named) || (job !== null && other !== null && job !== other))
    return null
  const kind = stepKindOf(state, named) ?? KIND_OF_EVENT[event]
  const settled = settledSteps(state)
  const answers = standingAnswers(state.log)
  /** When the ask `id` was set for: as my mail has it, else by my own word, a day alone. */
  const timeOf = (id: string): When | null => {
    const answer = answers.get(id)
    if (answer?.answer === "done") return null
    const mailed = appointmentOf(settled.get(id))?.at ?? null
    if (mailed !== null) return mailed
    if (answer?.answer === "scheduled" && answer.on !== undefined)
      return { day: answer.on, time: null, until: null, zone: null }
    const happens = requestFor(id)?.happens ?? null
    return happens?.is === "set" ? happens.at : null
  }
  // The last time they had set, however often they moved it.
  let at: When | null = null
  const seen = new Set<string>()
  for (
    let id: string | null = named;
    id !== null && at === null && over.has(id) && !seen.has(id);
    id = requestFor(id)?.replaces ?? null
  ) {
    seen.add(id)
    at = timeOf(id)
  }
  const { happens } = request
  const booked = appointmentOf(settled.get(outcomeId))?.at ?? null
  const now = [
    ...(happens === null
      ? []
      : happens.is === "set"
        ? [happens.at]
        : happens.times),
    ...(booked === null ? [] : [booked]),
  ]
  if (at !== null && now.some(isAt(at))) at = null
  const isSame = kind === request.kind
  return { how: !isSame ? "other" : at === null ? "again" : "moved", at }
}

/** The kind of step an ask's event tells before a deck does. */
const KIND_OF_EVENT: Readonly<Partial<Record<Outcome, NextStepKind>>> = {
  screen: "phone-screen",
  interview: "interview",
  offer: "offer",
  reply: "reply",
}

/** Whether a time is, or may be, `at`: a day alone may be any time of it. */
const isAt = (at: When): ((other: When) => boolean) => {
  const one = ownTime(at)
  return (other) => {
    const { day, minutes } = ownTime(other)
    return (
      day === one.day &&
      (minutes === null || one.minutes === null || minutes === one.minutes)
    )
  }
}

/** The deck, answer and step for the reply recorded as `outcomeId`. */
export function briefView(
  state: JobsState,
  outcomeId: string,
  today: string
): BriefView {
  const said = standingAnswers(withoutSlippedPlans(state, today).log).get(
    outcomeId
  )
  const answer = answersOn(state, today).get(outcomeId)
  const settled = settledSteps(state).get(outcomeId)
  const event = state.log.find((e) => e.id === outcomeId)
  const open =
    event?.type === "mail-waiting" ||
    (event?.type === "outcome" && openAskIds(state.log).has(outcomeId))
  return {
    brief: standingBriefs(state.briefs).get(outcomeId) ?? null,
    answer: said ?? null,
    step: stateOf(answer, settled),
    aheadOn: aheadOn(state, outcomeId, today),
    beside: besideOf(answer, settled),
    appointment:
      answer === undefined || goingThrough(answer)
        ? appointmentOf(settled)
        : null,
    board: noticeBoard(state.log, outcomeId),
    names: namesOf(state, applicationsOf(state), outcomeId),
    unmatched: event?.type === "mail-waiting",
    wrote:
      (event?.type === "outcome" || event?.type === "mail-waiting") &&
      event.source === "mail"
        ? event.on
        : null,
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
  outcomes: ReadonlyArray<string>,
  today: string
): ReadonlyArray<string> {
  const briefs = standingBriefs(state.briefs)
  const answers = answersOn(state, today)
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
   * Where it stands today: ahead (with no day too), or called off, which is
   * said for a week, or until the day it was for has gone.
   */
  readonly standing: "ahead" | "called-off"
  /** Whether its set day is still to come, so it can't be done yet (JT9). */
  readonly isTooSoon: boolean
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

/** How a request ended with nothing said of how it went: its day gone by, or what my mail has. */
type Unsaid = "passed" | "lapsed" | "done" | "called-off"

/** A request I answered, or that is over with nothing said, for Record's way back to it (#4642, #4769). */
export type EarlierAsk = {
  readonly outcomeId: string
  readonly company: string
  readonly role: string | null
  /** What it asked: its one kind of step when a deck says, else by its event. */
  readonly kind: NextStepKind | null
  readonly event: Owed["event"]
  /** The day it came. */
  readonly on: string
  /** What I said of it, or null where I said nothing. */
  readonly answer: Answered | null
  /** How it ended where I never said how it went; null for any other. */
  readonly unsaid: Unsaid | null
}

/** How each request ended with nothing said of how it went, by `today` and its id; null for any other. */
export function unsaidIn(
  state: JobsState,
  today: string
): (id: string) => Unsaid | null {
  const answers = standingAnswers(state.log)
  const settled = settledSteps(state)
  return (id) => {
    const answer = answers.get(id)
    if (answer !== undefined && !goingThrough(answer)) return null
    const { state: step } = stepState(null, settled.get(id) ?? null)
    if (step === "done") return step
    const isPast = hasPassed(state, id, today)
    // What I said since may have it still ahead.
    if (answer !== undefined && !isPast) return null
    if (step === "lapsed") return step
    if (isCalledOff(state, id)) return "called-off"
    return isPast ? "passed" : null
  }
}

/**
 * JT6 (promise, Change-Kind: story, #4642, #4769): each request I answered, and
 * each that is over with nothing said (its day gone by, or my mail has it done
 * or called off), once, the newest first by when I answered or the day it was for, the first `most`; but one a later email took the
 * place of, unanswered, is that later one. By my own word and its days alone:
 * one left out, put elsewhere or moved because its job ended would tell of a
 * rejection (C1896).
 * Family: my answers (none, put aside, scheduled, done, no, one after
 * another, taken back), its day gone by or not, by the phone or by my mail,
 * whether it matched a job, whether that job is listed,
 * ended or asked again since. Proof: `__tests__/briefs.test.ts`, "JT6", and
 * `__tests__/last-day.test.ts`.
 */
export function earlierAsks(
  state: JobsState,
  today: string,
  most: number
): { readonly asks: ReadonlyArray<EarlierAsk>; readonly hasMore: boolean } {
  const answers = standingAnswers(state.log)
  const settled = settledSteps(state)
  const over = overAsks(state)
  const unsaidOf = unsaidIn(state, today)
  const all = [
    ...standingOutcomes(state.log),
    ...state.log.flatMap((e) => (e.type === "mail-waiting" ? [e] : [])),
  ]
    .flatMap((e) => {
      if (!isYours(e.event)) return []
      const answer = answers.get(e.id) ?? null
      const unsaid = unsaidOf(e.id)
      if (answer === null && (unsaid === null || over.has(e.id))) return []
      const mail = settled.get(e.id)
      const gone =
        lastDay(state, e.id) ??
        (mail !== undefined && "due" in mail ? mail.due : e.on)
      return [
        {
          ask: { outcomeId: e.id, event: e.event, on: e.on, answer, unsaid },
          // A day is over at its end, after all that was said on it.
          at: answer === null ? `${gone}T99` : answer.at,
          day: answer === null ? gone : pacificDay(new Date(answer.at)),
        },
      ]
    })
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) ||
        b.at.localeCompare(a.at) ||
        b.ask.outcomeId.localeCompare(a.ask.outcomeId)
    )
  const applications = applicationsOf(state)
  return {
    asks: all.slice(0, most).map(({ ask }) => {
      const names = namesOf(state, applications, ask.outcomeId)
      return {
        ...ask,
        company: names?.company ?? BRIEF_WORDS.noName,
        role: names?.role ?? null,
        kind: stepKindOf(state, ask.outcomeId),
      }
    }),
    hasMore: all.length > most,
  }
}

/**
 * Every step I scheduled (or said go to, before that was retired), or my
 * mail showed booked while I said nothing (JOBMAIL-ACT), and haven't said is
 * done, soonest day first and those with no day after, while nothing since
 * the reply ended it (`openAskIds`), and its last day hasn't gone by
 * (`hasPassed`). One my mail says is off, and that I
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
  const answers = answersOn(state, today)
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
      if (hasPassed(state, a.outcomeId, today)) return []
      const brief = briefs.get(a.outcomeId) ?? null
      const names = namesOf(state, applications, a.outcomeId)
      const mail = settled.get(a.outcomeId)
      const beside = besideOf(answers.get(a.outcomeId), mail)
      const isOff =
        stepState(answers.get(a.outcomeId) ?? null, mail ?? null).state ===
        "cancelled"
      return [
        {
          outcomeId: a.outcomeId,
          company: names?.company ?? null,
          role: names?.role ?? null,
          standing: isOff ? "called-off" : "ahead",
          isTooSoon: aheadOn(state, a.outcomeId, today) !== null,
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
