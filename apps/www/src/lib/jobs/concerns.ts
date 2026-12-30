/**
 * What waits on me, as Jobs › Today sorts it (JC4, #4552): every open ask in
 * exactly one next step, and every next step in exactly one of five concerns.
 * An ask here is one that waits on me (`waitingAsks`), so an answered,
 * settled or ended one is in none of them, and a rejection is counted
 * nowhere (C1896).
 *
 * JT1: every ask the record has that waits on me is here once, wherever its
 * job stands: a pick passed, not sent yet, or gone from this phone.
 *
 * Read off the record each time, never kept: a view of it, with the exact
 * facts where the ask's deck has them (`some-ui.job-brief/4`) and less where
 * it doesn't. What isn't known is Needs clarification, never a guess.
 */
import { addDays, assertNever } from "@some-ui/core-utils"
import type { Board, NextStepKind, Request } from "@some-ui/job-desk"
import { ownDay, requestOf, standingBriefs, stepOf } from "@some-ui/job-desk"

import { namesOf } from "./briefs"
import type { Owed } from "./course"
import { applicationsOf, noticeBoard, waitingAsks } from "./course"
import type { JobsState } from "./model"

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
 * told those apart, just their day.
 */
export type AskDay = {
  readonly is: "answer-by" | "set" | "offered" | "theirs"
  readonly day: string
}

/** One ask that waits on me. */
export type Ask = {
  /** Its event's id. */
  readonly id: string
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
  /** Whether it answers an application the record has. */
  readonly matched: boolean
  readonly event: Owed["event"]
  /** Its kind of step, when a deck says. */
  readonly kind: NextStepKind | null
  readonly request: Request | null
  /** How its deck says it is done. */
  readonly via: "link" | "reply" | null
  readonly board: Board | null
}

/** The kind an ask's own event tells, before a deck does; a screen may be a call or a test. */
const KIND_OF: Readonly<Record<Owed["event"], NextStepKind | null>> = {
  reply: "reply",
  screen: null,
  interview: "interview",
  offer: "offer",
}

export function nextStepOf(facts: Facts): NextStep {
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
  if (request === null) return { is: "theirs", day: by }
  if (request.replyBy !== null)
    return { is: "answer-by", day: ownDay(request.replyBy) }
  return { is: request.happens?.is ?? "theirs", day: by }
}

/** Whether `day` calls for me now: it is today or tomorrow, or has gone by. */
export const isNear = ({ day }: AskDay, today: string): boolean =>
  day <= addDays(today, 1)

/** Soonest day first, then those with none; the longest waiting first among equals. */
const soonest = (a: Ask, b: Ask): number =>
  (a.day?.day ?? "9999").localeCompare(b.day?.day ?? "9999") ||
  a.on.localeCompare(b.on) ||
  a.id.localeCompare(b.id)

/** Every ask that waits on me, the soonest first. */
export function asksOf(state: JobsState): ReadonlyArray<Ask> {
  const briefs = standingBriefs(state.briefs)
  const applications = applicationsOf(state)
  const asks = waitingAsks(state.log).map(({ id, event, on, fingerprint }) => {
    const brief = briefs.get(id)
    const names = namesOf(state, applications, id)
    const request = brief === undefined ? null : requestOf(brief)
    const step = brief === undefined ? null : stepOf(brief)
    return {
      id,
      job: fingerprint,
      company: names?.company ?? "",
      role: names?.role ?? null,
      on,
      day: dayOfAsk(request, step?.by),
      step: nextStepOf({
        matched: fingerprint !== null,
        event,
        kind: step?.kind ?? null,
        request,
        via: step?.act?.via ?? null,
        board: noticeBoard(state.log, id),
      }),
    }
  })
  return asks.sort(soonest)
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

/** The concerns that hold any of `asks`, in Today's order. */
export const byConcern = (
  asks: ReadonlyArray<Ask>
): ReadonlyArray<Group<Concern>> =>
  grouped(CONCERNS, asks, (a) => concernOf(a.step))

/** The next steps of `concern` that hold any of `asks`. */
export const byStep = (
  asks: ReadonlyArray<Ask>,
  concern: Concern
): ReadonlyArray<Group<NextStep>> =>
  grouped(
    NEXT_STEPS.filter((s) => concernOf(s) === concern),
    asks,
    (a) => a.step
  )

/** Where Today stands: every concern, one concern's next steps, or one step's asks. */
export type Level =
  | { readonly at: "concerns" }
  | { readonly at: "steps"; readonly concern: Concern }
  | { readonly at: "asks"; readonly step: NextStep }

/** What a row opens, as the page its card names. */
export type Page = `concern:${Concern}` | `step:${NextStep}` | `ask:${string}`

/** The way to `page`: a level of Today's by its address, or an ask by its id. */
export function wayTo(
  page: Page
): { readonly ask: string } | { readonly search: LevelSearch } {
  const at = page.indexOf(":")
  const name = page.slice(at + 1)
  if (page.startsWith("ask:")) return { ask: name }
  return {
    search: {
      ...(isConcern(name) ? { concern: name } : {}),
      ...(isNextStep(name) ? { step: name } : {}),
    },
  }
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
export type LevelSearch = { concern?: Concern; step?: NextStep }

export function levelOf({ concern, step }: LevelSearch): Level {
  if (step !== undefined) return { at: "asks", step }
  return concern === undefined ? { at: "concerns" } : { at: "steps", concern }
}

/** What an address says of a level: a value no level has is passed over. */
export const levelSearch = ({
  concern,
  step,
}: Record<string, unknown>): LevelSearch => ({
  ...(isConcern(concern) ? { concern } : {}),
  ...(isNextStep(step) ? { step } : {}),
})
