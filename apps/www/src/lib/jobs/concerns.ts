/**
 * What waits on me, as Jobs › Today sorts it (JC4, #4552): every open ask in
 * exactly one next step, and every next step in exactly one of five concerns.
 * An ask here is one that waits on me (`waitingAsks`), so an answered,
 * settled or ended one is in none of them, and a rejection is counted
 * nowhere (C1896).
 *
 * JT1: every ask the record has that waits on me is here once, wherever its
 * job stands: a pick passed, not sent yet, or gone from this phone; but one
 * whose last day has gone by is on no list of what to do (JT10).
 *
 * JT4 (promise, Change-Kind: defect, #4639):
 * - Claim: asks, and what is booked (`./briefs`' `booked`), are listed by
 *   when they need me, the soonest first.
 * - Family: any two of either over their day (none, the same, another), their time
 *   that day (none, or one), its zone, and the order they came in.
 * - Tolerance: a time in a zone the email doesn't give, or none knows, is not
 *   ordered or said: its day stands for it, as that day's end. Of the hour a
 *   clock reads twice in autumn, either may come first. A row goes by the day
 *   for what is past, so one due earlier today still reads as due today.
 * - Proof: `__tests__/concerns.test.ts` and `briefs.test.ts`, "JT4".
 *
 * Read off the record each time, never kept: a view of it, with the exact
 * facts where the ask's deck has them (`some-ui.job-brief/4`) and less where
 * it doesn't. What isn't known is Needs clarification, never a guess.
 */
import { addDays, assertNever } from "@some-ui/core-utils"
import type { Board, NextStepKind, OwnTime, Request } from "@some-ui/job-desk"
import {
  byOwnTime,
  ownEnd,
  ownTime,
  requestOf,
  standingBriefs,
  stepOf,
} from "@some-ui/job-desk"

import type { BoardMessage } from "./board-message"
import { boardMessage } from "./board-message"
import { namesOf, overAsks } from "./briefs"
import { unplacedIn } from "./company-graph"
import type { Owed, WaitingAsk } from "./course"
import {
  applicationsOf,
  isYours,
  noticeBoard,
  openAskIds,
  savedForLater,
  withoutSlippedPlans,
  standingAnswers,
  waitingAsks,
} from "./course"
import type { FormDrafts } from "./drafts"
import { draftOf } from "./drafts"
import { hasPassed } from "./last-day"
import type { JobsState } from "./model"
import { askOwner } from "./voice-forms"

/** The five, in the order Today lists them. */
const CONCERNS = [
  "interview",
  "assessment",
  "question",
  "offer",
  "clarify",
] as const

export type Concern = (typeof CONCERNS)[number]

/** Each next step, and the one concern it is in; listed in this order. */
const CONCERN_OF = {
  "choose-time": "interview",
  "new-time": "interview",
  "confirm-time": "interview",
  "set-up": "interview",
  "take-online": "assessment",
  "send-back": "assessment",
  "see-task": "assessment",
  "send-something": "question",
  answer: "question",
  "read-on-board": "question",
  "draft-coming": "question",
  "send-draft": "question",
  decide: "offer",
  "which-job": "clarify",
  "what-asked": "clarify",
} as const satisfies Record<string, Concern>

export type NextStep = keyof typeof CONCERN_OF

const NEXT_STEPS = Object.keys(CONCERN_OF).filter(isNextStep)

function isNextStep(value: unknown): value is NextStep {
  return typeof value === "string" && Object.hasOwn(CONCERN_OF, value)
}

function isConcern(value: unknown): value is Concern {
  return CONCERNS.some((c) => c === value)
}

export const concernOf = (step: NextStep): Concern => CONCERN_OF[step]

/**
 * The day an ask names, and what it is: the last day to answer, the day it
 * is set for, the last of the times they offer, or, from a deck that never
 * told those apart, just their day. Each as it falls for me (`ownTime`).
 */
export type AskDay = {
  readonly is: "answer-by" | "set" | "offered" | "theirs"
  readonly day: string
  /** Its minutes after midnight, on my clock, or null when it gives none. */
  readonly minutes: number | null
}

/** My own work, in the order Today lists it, apart from what is new. */
const WORKS = ["started", "later", "awaiting"] as const

/**
 * What of my work an ask is: `started`, one I began and haven't answered, on
 * this phone, or whose message I pasted; `later`, one I put aside; `awaiting`, a call or interview I
 * said I booked, its day not known yet by me or my mail.
 */
export type Work = (typeof WORKS)[number]

function isWork(value: unknown): value is Work {
  return WORKS.some((w) => w === value)
}

/** One ask that waits on me, or on their word (`awaiting`). */
export type Ask = {
  /** Its event's id. */
  readonly id: string
  /** Its one place: new, or part of my work. */
  readonly at: "new" | Work
  readonly step: NextStep
  /** Its application's fingerprint, or null when it matched none. */
  readonly job: string | null
  readonly company: string
  /** The job, or null when it matched none. */
  readonly role: string | null
  /** The day it came. */
  readonly on: string
  readonly day: AskDay | null
}

/** What an ask is known by. */
type Facts = {
  /** Whether it can be about one job alone: not said of two at its company. */
  readonly matched: boolean
  readonly event: Owed["event"]
  /** Its kind of step, when a deck says. */
  readonly kind: NextStepKind | null
  readonly request: Request | null
  /** How its deck says it is done. */
  readonly via: "link" | "reply" | null
  readonly board: Board | null
  /** Where its message stands, when I pasted one from a board (`./board-message`). */
  readonly message: BoardMessage["is"]
}

/** The kind an ask's own event tells, before a deck does; a screen may be a call or a test. */
const KIND_OF: Readonly<Record<Owed["event"], NextStepKind | null>> = {
  reply: "reply",
  screen: null,
  interview: "interview",
  offer: "offer",
}

/** Where its message stands for its next step: one with no draft to wait for or send is mine to read there. */
const stepMessage = (message: BoardMessage): BoardMessage["is"] =>
  (message.is === "asked" && message.isLate) ||
  (message.is === "drafted" && message.draft === null)
    ? "unread"
    : message.is

export function nextStepOf(facts: Facts): NextStep {
  if (facts.message === "asked") return "draft-coming"
  if (facts.message === "drafted") return "send-draft"
  if (!facts.matched) return "which-job"
  const kind = facts.kind ?? KIND_OF[facts.event]
  switch (kind) {
    case null: {
      return "what-asked"
    }
    case "phone-screen":
    case "interview": {
      const { happens, replaces } = facts.request ?? {
        happens: null,
        replaces: null,
      }
      if (happens?.is === "set") return "confirm-time"
      if (replaces !== null) return "new-time"
      return happens === null ? "set-up" : "choose-time"
    }
    case "assessment": {
      return facts.via === null
        ? "see-task"
        : facts.via === "link"
          ? "take-online"
          : "send-back"
    }
    case "form": {
      return "send-something"
    }
    case "reply": {
      return facts.board === null ? "answer" : "read-on-board"
    }
    case "offer": {
      return "decide"
    }
    default: {
      return assertNever(kind)
    }
  }
}

function dayOfAsk(
  request: Request | null,
  by: string | null | undefined
): AskDay | null {
  if (by === null || by === undefined) return null
  if (request === null) return { is: "theirs", day: by, minutes: null }
  if (request.replyBy !== null)
    return { is: "answer-by", ...ownEnd(request.replyBy) }
  const { happens } = request
  if (happens === null) return { is: "theirs", day: by, minutes: null }
  if (happens.is === "set") return { is: "set", ...ownTime(happens.at) }
  const last = happens.times.map(ownEnd).sort(byOwnTime).at(-1)
  return { is: "offered", ...(last ?? { day: by, minutes: null }) }
}

/** Whether `day` calls for me now: it is today or tomorrow, or has gone by. */
export const isNear = ({ day }: AskDay, today: string): boolean =>
  day <= addDays(today, 1)

/** With no day at all, after every one that has. */
const UNDATED: OwnTime = { day: "9999", minutes: null }

/** Soonest first, then those with no day; the longest waiting first among equals. */
export const soonest = (a: Ask, b: Ask): number =>
  byOwnTime(a.day ?? UNDATED, b.day ?? UNDATED) ||
  a.on.localeCompare(b.on) ||
  a.id.localeCompare(b.id)

/** What I said I booked with no day, while its job goes on and no mail says one. */
function awaitingDay(state: JobsState): ReadonlyArray<WaitingAsk> {
  const open = openAskIds(state.log)
  const answers = standingAnswers(state.log)
  const over = overAsks(state)
  const settled = new Set(
    state.log.flatMap((e) =>
      e.type === "step-settled" || e.type === "step-booking"
        ? [e.outcomeId]
        : []
    )
  )
  return state.log.flatMap((e) => {
    if (e.type !== "outcome" || !isYours(e.event)) return []
    const a = answers.get(e.id)
    return a?.answer === "scheduled" &&
      a.on === undefined &&
      open.has(e.id) &&
      !settled.has(e.id) &&
      !over.has(e.id)
      ? [
          {
            id: e.id,
            event: e.event,
            on: e.on,
            fingerprint: e.fingerprint,
          },
        ]
      : []
  })
}

/** Every ask that waits on me, or awaits a day, the soonest first, but one whose last day has gone by on `today` (`hasPassed`). */
export function asksOf(
  record: JobsState,
  drafts: FormDrafts,
  today: string
): ReadonlyArray<Ask> {
  const state = withoutSlippedPlans(record, today)
  const briefs = standingBriefs(state.briefs)
  const later = savedForLater(state.log)
  const applications = applicationsOf(state)
  const unplaced = unplacedIn(state)
  const placeOf = (id: string): Ask["at"] => {
    if (later.has(id)) return "later"
    // What I pasted is begun too, on every phone.
    return draftOf(drafts, askOwner(id), "ask") === null &&
      boardMessage(state, id, today).is === "unread"
      ? "new"
      : "started"
  }
  const ask = (
    { id, event, on, fingerprint }: WaitingAsk,
    at: Ask["at"]
  ): Ask => {
    const brief = briefs.get(id)
    const names = namesOf(state, applications, id)
    const request = brief === undefined ? null : requestOf(brief)
    const step = brief === undefined ? null : stepOf(brief)
    return {
      id,
      at,
      job: fingerprint,
      company: names?.company ?? "",
      role: names?.role ?? null,
      on,
      // One I answered owes them no day: only the one it is set for.
      day:
        at !== "awaiting"
          ? dayOfAsk(request, step?.by)
          : request?.happens?.is === "set"
            ? { is: "set", ...ownTime(request.happens.at) }
            : null,
      step: nextStepOf({
        matched: fingerprint !== null || !unplaced.has(id),
        event,
        kind: step?.kind ?? null,
        request,
        via: step?.act?.via ?? null,
        board: noticeBoard(state.log, id),
        message: stepMessage(boardMessage(state, id, today)),
      }),
    }
  }
  return [
    ...waitingAsks(state).map((w) => ask(w, placeOf(w.id))),
    ...awaitingDay(state)
      .map((w) => ask(w, "awaiting"))
      .filter((a) => concernOf(a.step) === "interview"),
  ]
    .filter((a) => !hasPassed(state, a.id, today))
    .sort(soonest)
}

/** Those of `asks` that `level` lists. */
export const asksAt = (
  asks: ReadonlyArray<Ask>,
  level: Level
): ReadonlyArray<Ask> => {
  switch (level.at) {
    case "concerns": {
      return asks
    }
    case "steps": {
      return asks.filter((a) => concernOf(a.step) === level.concern)
    }
    case "asks": {
      return asks.filter((a) => a.step === level.step)
    }
    case "work": {
      return asks.filter((a) => a.at === level.work)
    }
    default: {
      return assertNever(level)
    }
  }
}

/** Some asks under one name: a concern's, or a next step's. */
export type Group<K> = { readonly key: K; readonly asks: ReadonlyArray<Ask> }

function grouped<K>(
  keys: ReadonlyArray<K>,
  asks: ReadonlyArray<Ask>,
  of: (ask: Ask) => K
): ReadonlyArray<Group<K>> {
  return keys.flatMap((key) => {
    const own = asks.filter((a) => of(a) === key)
    return own.length === 0 ? [] : [{ key, asks: own }]
  })
}

/** Those not begun, put aside or booked: what a concern counts. */
export const newOf = (asks: ReadonlyArray<Ask>): ReadonlyArray<Ask> =>
  asks.filter((a) => a.at === "new")

/** The concerns that hold any of `asks`, in Today's order. */
export const byConcern = (
  asks: ReadonlyArray<Ask>
): ReadonlyArray<Group<Concern>> =>
  grouped(CONCERNS, newOf(asks), (a) => concernOf(a.step))

/** The next steps of `concern` that hold any of `asks`. */
export const byStep = (
  asks: ReadonlyArray<Ask>,
  concern: Concern
): ReadonlyArray<Group<NextStep>> =>
  grouped(
    NEXT_STEPS.filter((s) => concernOf(s) === concern),
    newOf(asks),
    (a) => a.step
  )

/** My work that holds any of `asks`, in Today's order. */
export const byWork = (asks: ReadonlyArray<Ask>): ReadonlyArray<Group<Work>> =>
  WORKS.flatMap((key) => {
    const own = asks.filter((a) => a.at === key)
    return own.length === 0 ? [] : [{ key, asks: own }]
  })

/** Where Today stands: every concern, one concern's next steps, or one step's asks. */
export type Level =
  | { readonly at: "concerns" }
  | { readonly at: "steps"; readonly concern: Concern }
  | { readonly at: "asks"; readonly step: NextStep }
  | { readonly at: "work"; readonly work: Work }

/** What a row opens, as the page its card names. */
export type Page =
  | `concern:${Concern}`
  | `step:${NextStep}`
  | `work:${Work}`
  | `ask:${string}`
  | `company:${string}`

/** The way to `page`: a level of Today's by its address, an ask by its id, or a company by an ask of it. */
export function wayTo(
  page: Page
):
  | { readonly ask: string }
  | { readonly company: string }
  | { readonly search: LevelSearch } {
  const at = page.indexOf(":")
  const name = page.slice(at + 1)
  if (page.startsWith("ask:")) return { ask: name }
  if (page.startsWith("company:")) return { company: name }
  return { search: levelSearch({ concern: name, step: name, work: name }) }
}

/** What a tap on a row of my work opens: its asks, or its one ask itself. */
export function opensWork({ key, asks }: Group<Work>): Page {
  const [only, ...rest] = asks
  return rest.length === 0 ? `ask:${only.id}` : `work:${key}`
}

/** What a tap on a next step's row opens: its asks, or its one ask itself. */
export function opensStep({ key, asks }: Group<NextStep>): Page {
  const [only, ...rest] = asks
  return rest.length === 0 ? `ask:${only.id}` : `step:${key}`
}

/** What a tap on a concern's row opens: a level with one choice is passed by. */
export function opensConcern({ key, asks }: Group<Concern>): Page {
  const [only, ...rest] = byStep(asks, key)
  return rest.length === 0 ? opensStep(only) : `concern:${key}`
}

/** A level as the address says it. */
export type LevelSearch = { concern?: Concern; step?: NextStep; work?: Work }

export function levelOf({ concern, step, work }: LevelSearch): Level {
  if (work !== undefined) return { at: "work", work }
  if (step !== undefined) return { at: "asks", step }
  return concern === undefined ? { at: "concerns" } : { at: "steps", concern }
}

/** What an address says of a level: a value no level has is passed over. */
export const levelSearch = ({
  concern,
  step,
  work,
}: Record<string, unknown>): LevelSearch => ({
  ...(isConcern(concern) ? { concern } : {}),
  ...(isNextStep(step) ? { step } : {}),
  ...(isWork(work) ? { work } : {}),
})
