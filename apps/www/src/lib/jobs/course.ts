/**
 * The applications on the Jobs log (`./model`): every pick taken, and every
 * application home read from a board's confirmation email (#3789, C1940),
 * the outcomes that stand for each, and its course (applying, unsent,
 * waiting or ended) with what a later outcome could still say. Beside them,
 * the replies that wait on me but answer no application (C1942).
 */
import { addDays } from "@some-ui/core-utils"
import type { Board, Pick, AskSent } from "@some-ui/job-desk"
import { noticeBoardOf, replacedIn, standingBriefs } from "@some-ui/job-desk"

import { digestOf } from "./digests"
import { hasPassed, isPlanSlipped } from "./last-day"
import type { DebriefResult, JobEvent, JobsState, Outcome } from "./model"
import type { Progress } from "./standing"
import { byRecorded, debriefOf, progressOf } from "./standing"

/**
 * An application: a pick I took on the phone (`pick`), or one home read
 * from a board's confirmation email (`mail`), which has no pick and no
 * steps before it was sent. Either is matched to its outcomes by
 * `fingerprint`.
 */
export type Application = {
  /** Unique among the applications, for a list's key. */
  key: string
  /** The day it was picked, or for one from mail, the day it was sent. */
  day: string
  fingerprint: string
  company: string
  title: string
  /** The outcomes that stand, oldest first: by day, then by when within it. */
  outcomes: ReadonlyArray<{
    id: string
    event: Outcome
    on: string
    /** When it was recorded: for one home read from mail, when the reply was sent. */
    at: string
  }>
  /**
   * The day they last wrote that it goes on, asking nothing, or null (#4607).
   * It stays whatever came since: taken away, it would say what did (C3099).
   */
  goingOn: string | null
} & (
  | { via: "pick"; pick: Pick; progress: Progress }
  | { via: "mail"; board: Board; location: string }
)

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

/**
 * The replies whose step no longer waits on me: those I answered
 * (`standingAnswers`), and those my mail settled while I said nothing
 * (`step-settled`, JOBMAIL-ACT: booked, done or lapsed; `step-booking`,
 * #4550: booked, or called off).
 */
export function stepsTaken(log: ReadonlyArray<JobEvent>): ReadonlySet<string> {
  return new Set([
    ...standingAnswers(log).keys(),
    ...log.flatMap((e) =>
      e.type === "step-settled" || e.type === "step-booking"
        ? [e.outcomeId]
        : []
    ),
  ])
}

/**
 * The replies home read from mail that wait on me and answer no application
 * (C1942), oldest first, less those whose step I answered or my mail
 * settled (`stepsTaken`). A reply is
 * never taken back: `outcome-withdrawn` says an outcome was wrong.
 */
export function waitingReplies(
  log: ReadonlyArray<JobEvent>
): ReadonlyArray<JobEvent & { type: "mail-waiting" }> {
  const taken = stepsTaken(log)
  return log.filter(
    (e): e is JobEvent & { type: "mail-waiting" } =>
      e.type === "mail-waiting" && !taken.has(e.id)
  )
}

/**
 * The job board whose message notice the reply `id` is, or null: a reply
 * home read from mail as a board's notice that a company wrote to me there,
 * its words behind the board's login, says which board by its note
 * (`BOARD_NOTICE_NOTES`, MAIL.md step 5, C2235), so every place it shows can
 * badge it with the board.
 */
export function noticeBoard(
  log: ReadonlyArray<JobEvent>,
  id: string
): Board | null {
  for (const e of log) {
    if (e.id !== id) continue
    if (
      (e.type === "outcome" && e.source === "mail") ||
      e.type === "mail-waiting"
    ) {
      return noticeBoardOf(e.note) ?? null
    }
  }
  return null
}

type Standing = ReadonlyArray<JobEvent & { type: "outcome" }>

/**
 * The outcomes of `standing` that answer `fingerprint`, by the day each
 * happened, then when within it: an outcome home read from mail reaches the
 * log when the phone next hears from home, which can be after one recorded
 * since (#3789). Its `at` is when the reply was sent.
 */
function outcomesFor(
  standing: Standing,
  fingerprint: string
): Application["outcomes"] {
  return standing
    .flatMap((o) =>
      o.fingerprint === fingerprint
        ? [{ id: o.id, event: o.event, on: o.on, at: o.at }]
        : []
    )
    .sort(
      (a, b) =>
        a.on.localeCompare(b.on) || Date.parse(a.at) - Date.parse(b.at) || 0
    )
}

/** The day of the newest news in `log` that each application goes on, by its fingerprint. */
const goingOnIn = (log: ReadonlyArray<JobEvent>): ReadonlyMap<string, string> =>
  new Map(
    byRecorded(log.filter((e) => e.type === "going-on")).map((e) => [
      e.fingerprint,
      e.on,
    ])
  )

type AnyAnswer = JobEvent & { type: "answered" }

/** An answer I gave to what waited on me; one put aside is none (`savedForLater`). */
export type Answered = Exclude<AnyAnswer, { answer: "later" }>

/**
 * The answer that stands for each outcome or reply I answered, by its id:
 * the newest, by when it was given and then by id, since I may answer one
 * more than once and every answer is kept (home's invariant 16). An answer
 * to an outcome I took back means nothing while it is taken back, so none
 * stands for it. Any answer stops it waiting on me.
 */
export function standingAnswers(
  log: ReadonlyArray<JobEvent>
): ReadonlyMap<string, Answered> {
  const withdrawn = new Set(
    log.flatMap((e) => (e.type === "outcome-withdrawn" ? [e.outcomeId] : []))
  )
  const standing = new Map<string, Answered>()
  for (const e of log) {
    if (e.type !== "answered" || e.answer === "later") continue
    if (withdrawn.has(e.outcomeId)) continue
    const held = standing.get(e.outcomeId)
    if (
      held === undefined ||
      Date.parse(e.at) - Date.parse(held.at) > 0 ||
      (e.at === held.at && e.id > held.id)
    ) {
      standing.set(e.outcomeId, e)
    }
  }
  return standing
}

/** What I put aside for later and haven't answered since, by its ask's id. */
export function savedForLater(
  log: ReadonlyArray<JobEvent>
): ReadonlySet<string> {
  const answered = standingAnswers(log)
  return new Set(
    log.flatMap((e) =>
      e.type === "answered" &&
      e.answer === "later" &&
      !answered.has(e.outcomeId)
        ? [e.outcomeId]
        : []
    )
  )
}

/**
 * Every application, newest first, with what has happened since: each pick
 * taken, then each one home read from mail whose fingerprint no pick taken
 * has among those listed (the mail pass puts none for a pick it knows; one
 * that slips through is the pick's), once per fingerprint, the newest.
 */
export function applicationsOf(state: JobsState): ReadonlyArray<Application> {
  const seen = new Set<string>()
  const taken = new Set<string>()
  const found: Array<Application> = []
  const standing = standingOutcomes(state.log)
  const goingOn = goingOnIn(state.log)
  // Newest first by when each was recorded, the same on every phone (TP1).
  for (const e of byRecorded(state.log).reverse()) {
    if (e.type !== "taken") continue
    const key = `${e.day}/${e.pickId}`
    if (seen.has(key)) continue
    seen.add(key)
    const pick = digestOf(state, e.day)?.picks.find((p) => p.id === e.pickId)
    const progress = progressOf(state, e.day, e.pickId)
    if (!pick || progress.kind === "passed" || progress.kind === "archived")
      continue
    // Only a pick the list shows stands for its posting: one passed or
    // archived leaves an application sent through a board to show.
    taken.add(e.fingerprint)
    found.push({
      via: "pick",
      key,
      day: e.day,
      fingerprint: e.fingerprint,
      company: pick.posting.company,
      title: pick.posting.title,
      pick,
      progress,
      outcomes: outcomesFor(standing, e.fingerprint),
      goingOn: goingOn.get(e.fingerprint) ?? null,
    })
  }
  for (const e of byRecorded(state.log).reverse()) {
    if (e.type !== "applied" || taken.has(e.fingerprint)) continue
    taken.add(e.fingerprint)
    found.push({
      via: "mail",
      key: `mail/${e.id}`,
      day: e.on,
      fingerprint: e.fingerprint,
      company: e.company,
      title: e.title,
      board: e.board,
      location: e.location,
      outcomes: outcomesFor(standing, e.fingerprint),
      goingOn: goingOn.get(e.fingerprint) ?? null,
    })
  }
  return found.sort((a, b) => b.day.localeCompare(a.day))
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
 * - `applying`: not debriefed yet;
 * - `unsent`: debriefed as given up or closed;
 * - `waiting`: sent on `since`, its furthest stage so far (null for none),
 *   and the outcomes still ahead of it;
 * - `ended`: sent on `since`, its newest outcome an ending, on `on`. `next`
 *   is what a later outcome could still say (a stage past `reached`, or a
 *   rejection after the silence), offered only when asked, since the log
 *   keeps the ending and the newest outcome is the one that stands.
 *
 * `owed` is every ask of its job still open, oldest first (C3078): each
 * reply, screen, interview or offer that I haven't answered, my mail hasn't
 * settled, and nothing since ended (`openAsks`), until its last day has gone
 * by (`hasPassed`), whenever it came: before I
 * said I had sent it, or while I still haven't (JT3). A posting picked twice
 * is two applications, and both show them.
 */
export type Course =
  | { kind: "applying"; owed: ReadonlyArray<Owed> }
  | {
      kind: "unsent"
      result: Exclude<DebriefResult, "submitted">
      owed: ReadonlyArray<Owed>
    }
  | {
      kind: "waiting"
      since: string
      reached: Outcome | null
      next: ReadonlyArray<Outcome>
      owed: ReadonlyArray<Owed>
    }
  | {
      kind: "ended"
      since: string
      by: Ending
      on: string
      reached: Outcome | null
      next: ReadonlyArray<Outcome>
      owed: ReadonlyArray<Owed>
    }

/**
 * The outcomes after which the next step is the owner's: a reply that asks
 * something, a screen or an assessment, an interview to set up, an offer
 * to answer (#3789: what the mail pass reads shows here).
 */
type Yours = Exclude<(typeof STAGES)[number], "viewed">

/** An outcome whose next step is mine, by its event's id, and the day it came. */
export type Owed = { id: string; event: Yours; on: string }

/** Every stage past `viewed`, so a stage added to `STAGES` waits on you too. */
const YOURS: ReadonlyArray<Yours> = STAGES.filter(
  (o): o is Yours => o !== "viewed"
)

/** Whether the next step after outcome `o` is the owner's. */
export function isYours(o: Outcome): o is Yours {
  return YOURS.some((y) => y === o)
}

/**
 * Of an application's outcomes, oldest first, those whose next step is mine
 * and that no rejection since ended, whether or not I answered. No ask ends
 * another, nor does an offer or a silence said on the phone (C3078).
 */
function openAsks(outcomes: Application["outcomes"]): ReadonlyArray<Owed> {
  return outcomes.flatMap(({ id, event, on }, i) =>
    isYours(event) && !outcomes.slice(i).some((o) => o.event === "rejected")
      ? [{ id, event, on }]
      : []
  )
}

/** The ids of every ask of any application in `log` that no rejection since ended (`openAsks`). */
export function openAskIds(log: ReadonlyArray<JobEvent>): ReadonlySet<string> {
  const standing = standingOutcomes(log)
  return new Set(
    [...new Set(standing.map((o) => o.fingerprint))].flatMap((fingerprint) =>
      openAsks(outcomesFor(standing, fingerprint)).map((o) => o.id)
    )
  )
}

const readOn = new WeakMap<
  JobsState,
  { readonly today: string; readonly state: JobsState }
>()

/**
 * The record as its lists read it on `today`: without my answer to work they
 * gave no day for, once the day I planned it has gone by, so it waits on me as
 * it did before I planned it. A view: the record keeps what I said, and it
 * reads as I said it where the ask is open no more, with no word of why
 * (C1896).
 */
export function withoutSlippedPlans(
  state: JobsState,
  today: string
): JobsState {
  const known = readOn.get(state)
  if (known?.today === today) return known.state
  const open = openAskIds(state.log)
  const unmatched = new Set(
    state.log.flatMap((e) => (e.type === "mail-waiting" ? [e.id] : []))
  )
  const slipped = new Map(
    [...standingAnswers(state.log).values()].flatMap((a) =>
      (a.answer === "scheduled" || a.answer === "go") &&
      (open.has(a.outcomeId) || unmatched.has(a.outcomeId)) &&
      isPlanSlipped(state, a.outcomeId, today)
        ? [[a.outcomeId, Date.parse(a.at)] as const]
        : []
    )
  )
  // What I put aside since stays so.
  const log = state.log.filter(
    (e) =>
      e.type !== "answered" ||
      Date.parse(e.at) > (slipped.get(e.outcomeId) ?? -Infinity)
  )
  const read = slipped.size === 0 ? state : { ...state, log }
  readOn.set(state, { today, state: read })
  return read
}

/** An ask that waits on me, and the job it is about: its fingerprint, or null when it matched none. */
export type WaitingAsk = Owed & { readonly fingerprint: string | null }

/**
 * Every ask of the record that waits on me: of a job, whether or not an
 * application here has it (a pick passed or not sent yet, one whose digest
 * this phone lacks, a reply from before I said I had sent it), and each reply
 * that matched none (`waitingReplies`). Only what I or my mail said ends one
 * (`openAskIds`, `stepsTaken`), or a later one took its place
 * (`replacedAsks`), so none is left out for where its job stands.
 */
export function waitingAsks(state: JobsState): ReadonlyArray<WaitingAsk> {
  const { log } = state
  const replaced = replacedAsks(state)
  const open = openAskIds(log)
  const taken = stepsTaken(log)
  return [
    ...log.flatMap((e) =>
      e.type === "outcome" &&
      isYours(e.event) &&
      open.has(e.id) &&
      !taken.has(e.id)
        ? [{ id: e.id, event: e.event, on: e.on, fingerprint: e.fingerprint }]
        : []
    ),
    ...waitingReplies(log).map(({ id, event, on }) => ({
      id,
      event,
      on,
      fingerprint: null,
    })),
  ].filter((w) => !replaced.has(w.id))
}

/** Every ask of `log` as it was sent, by its id. */
export const asksSent = (
  log: ReadonlyArray<JobEvent>
): ReadonlyMap<string, AskSent> =>
  new Map(
    log.flatMap((e): ReadonlyArray<[string, AskSent]> =>
      e.type === "outcome"
        ? [[e.id, { sent: e.at, fingerprint: e.fingerprint }]]
        : e.type === "mail-waiting"
          ? [[e.id, { sent: e.at, fingerprint: null }]]
          : []
    )
  )

const replacements = new WeakMap<JobsState, ReadonlyMap<string, string>>()

/**
 * Each ask a later email took the place of, by its own words (an interview
 * moved, its time to choose again), and the ask that did (`replacedIn`). It
 * waits on me no more, and what was booked for it before isn't ahead. Read
 * once a state, since every application asks.
 */
export function replacedAsks(state: JobsState): ReadonlyMap<string, string> {
  const known = replacements.get(state)
  if (known !== undefined) return known
  const asks = asksSent(state.log)
  const withdrawn = new Set(
    state.log.flatMap((e) =>
      e.type === "outcome-withdrawn" ? [e.outcomeId] : []
    )
  )
  const found = replacedIn(standingBriefs(state.briefs), asks, withdrawn)
  replacements.set(state, found)
  return found
}

function isEnding(o: Outcome): o is Ending {
  return ENDINGS.some((e) => e === o)
}

/**
 * The day `application` was sent, or its course when it never was: a pick's
 * by its debrief, one from mail the day its confirmation was sent.
 */
function sentOn(
  state: JobsState,
  application: Application,
  dayOf: (at: Date) => string
):
  | string
  | { kind: "applying" }
  | Omit<Extract<Course, { kind: "unsent" }>, "owed"> {
  if (application.via === "mail") return application.day
  const { progress } = application
  if (progress.kind !== "done") return { kind: "applying" }
  if (progress.result !== "submitted")
    return { kind: "unsent", result: progress.result }
  const debrief = debriefOf(state, application.day, application.pick.id)
  return debrief ? dayOf(new Date(debrief.at)) : application.day
}

/** An application's course on local day `today`, its debrief day by `dayOf`. */
export function courseOf(
  state: JobsState,
  application: Application,
  today: string,
  dayOf: (at: Date) => string
): Course {
  const since = sentOn(state, application, dayOf)
  // Whatever day each came and wherever the application stands: only what was
  // said of an ask ends it (JT3, as Today's `waitingAsks`), or its day gone by.
  const answered = stepsTaken(withoutSlippedPlans(state, today).log)
  const replaced = replacedAsks(state)
  const owed = openAsks(application.outcomes).filter(
    (o) =>
      !answered.has(o.id) &&
      !replaced.has(o.id) &&
      !hasPassed(state, o.id, today)
  )
  if (typeof since !== "string") return { ...since, owed }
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
      owed,
    }
  }
  const unanswered = furthest <= STAGES.indexOf("viewed")
  const silent =
    unanswered && owed.length === 0 && today >= addDays(since, NO_REPLY_DAYS)
      ? (["no-reply-30d"] as const)
      : []
  return {
    kind: "waiting",
    since,
    reached,
    next: [...ahead, "rejected", ...silent],
    owed,
  }
}
