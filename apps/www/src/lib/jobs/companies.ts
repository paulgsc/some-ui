/**
 * What one company asks of me, together and in order (JC19, #4720): every ask
 * of the record under the application the job desk's `graphOf` has it in. A
 * view, like the graph: nothing here records a thing, and each ask keeps its
 * own answer.
 *
 * JG2 (promise, Change-Kind: story):
 * - Claim: every ask Today has is on one company's page, in one part of it;
 *   each that ended is there still, with how, but for one a later email took
 *   the place of that is itself left out; and what only a rejection took off
 *   Today is left out here too, and never given an ending (C1896).
 * - Family: a company spelt two ways, unnamed, or writing of two jobs; an ask
 *   matched or not; new, begun, put aside or booked; due before, on or after
 *   today, or with no day; answered each way, before its day or after, lapsed,
 *   called off this week or before, done by mail or replaced; each with and
 *   without a rejection of its job after it.
 * - Proof: `__tests__/companies.test.ts`.
 */
import type { NextStepKind } from "@some-ui/job-desk"
import { stepState } from "@some-ui/job-desk"

import {
  answersOn,
  booked,
  goingThrough,
  overAsks,
  settledSteps,
  stepKindOf,
} from "./briefs"
import type { Company } from "./company-graph"
import { companiesOf } from "./company-graph"
import type { Ask } from "./concerns"
import { asksOf, soonest } from "./concerns"
import type { Answered, Owed } from "./course"
import { isYours, replacedAsks, standingAnswers } from "./course"
import type { FormDrafts } from "./drafts"
import type { JobsState } from "./model"

/** Some of one company's asks that wait on me, in the order to take them. */
type InOrder = {
  /** The one to do first: the soonest that can still be met, else the first late. */
  readonly next: Ask
  /** Those whose day has gone by, the oldest first. */
  readonly late: ReadonlyArray<Ask>
  /** The rest, the soonest first and those with no day last. */
  readonly then: ReadonlyArray<Ask>
}

/** Whether the day an ask names has gone by. */
export const isLate = ({ day }: Ask, today: string): boolean =>
  day !== null && day.day < today

/** `asks`, in Today's order, as a company's page takes them; null with none. */
export function inOrder(
  asks: ReadonlyArray<Ask>,
  today: string
): InOrder | null {
  const late = asks.filter((a) => isLate(a, today))
  const ahead = asks.filter((a) => !isLate(a, today))
  const next = ahead.at(0) ?? late.at(0)
  return next === undefined
    ? null
    : {
        next,
        late: late.filter((a) => a !== next),
        then: ahead.filter((a) => a !== next),
      }
}

/** Those of `asks` that are `company`'s. */
const asksFrom = (
  company: Company,
  asks: ReadonlyArray<Ask>
): ReadonlyArray<Ask> => asks.filter((a) => company.asks.has(a.id))

/**
 * What Today's list of companies holds as it opens, so that no news and no
 * midnight moves it (HS1): past midnight it may lead with another than the
 * page opened from it, until Today is opened again.
 */
export type Front = {
  readonly day: string
  /** Mine begun or put aside then: each stays while I look, till I answer it. */
  readonly work: ReadonlyArray<Ask>
  /** Each company two or more are from, as it was told then, in the order shown. */
  readonly several: ReadonlyArray<Company>
}

/** Today's list of companies as it opens, from every ask of the record. */
export function frontOf(
  state: JobsState,
  asks: ReadonlyArray<Ask>,
  day: string
): Front {
  const waits = asks.filter((a) => a.at !== "awaiting")
  return {
    day,
    work: waits.filter((a) => a.at !== "new"),
    several: companiesOf(state)
      .map((company) => ({ company, own: asksFrom(company, waits) }))
      .filter(({ own }) => own.length > 1)
      .sort((a, b) => soonest(a.own[0], b.own[0]))
      .map(({ company }) => company),
  }
}

/** One company that asks several things, as Today's card of it says. */
export type Several = {
  readonly company: Company
  readonly asks: ReadonlyArray<Ask>
  readonly next: Ask
}

/** `front`'s companies as they stand now: `listed` is what Today lists, and `work` mine now. */
export function severalIn(
  state: JobsState,
  front: Front,
  listed: ReadonlyArray<Ask>,
  work: ReadonlyArray<Ask>
): ReadonlyArray<Several> {
  const answered = standingAnswers(state.log)
  const waits = new Map(
    [
      ...front.work.filter((a) => !answered.has(a.id)),
      ...listed,
      ...work.filter((a) => a.at !== "awaiting"),
    ].map((a) => [a.id, a])
  )
  const asks = [...waits.values()].sort(soonest)
  return front.several.flatMap((company) => {
    const own = asksFrom(company, asks)
    const order = inOrder(own, front.day)
    return own.length < 2 || order === null
      ? []
      : [{ company, asks: own, next: order.next }]
  })
}

/** How an ask ended: what I said of it, or what my mail showed while I said nothing. */
type Ending =
  | { readonly how: "answered"; readonly answer: Answered }
  | { readonly how: "lapsed" | "done" | "called-off" | "replaced" }

/** An ask that waits on no one now. */
export type Earlier = {
  readonly id: string
  readonly event: Owed["event"]
  readonly kind: NextStepKind | null
  /** The day it came. */
  readonly on: string
  readonly ending: Ending
}

/** One company's page: what it asks of me now, and what it asked before. */
export type CompanyPage = {
  readonly company: Company
  /** The day it was opened: what is late, and the order, are as of then. */
  readonly day: string
  /** Those that wait on me, in Today's order. */
  readonly mine: ReadonlyArray<Ask>
  /** What I booked, or my mail did, by id: `booked` has each. */
  readonly ahead: ReadonlySet<string>
  /** The newest first. */
  readonly earlier: ReadonlyArray<Earlier>
}

/** What waits on me of `company`, and what is booked there. */
function standingAt(
  state: JobsState,
  drafts: FormDrafts,
  today: string,
  company: Company
): Pick<CompanyPage, "mine" | "ahead"> {
  return {
    mine: asksFrom(company, asksOf(state, drafts)).filter(
      (a) => a.at !== "awaiting"
    ),
    ahead: new Set(
      booked(state, today).flatMap((b) =>
        company.asks.has(b.outcomeId) ? [b.outcomeId] : []
      )
    ),
  }
}

/** The page of the company that asked `id`, or null for an ask the record lacks. */
export function companyPage(
  state: JobsState,
  drafts: FormDrafts,
  today: string,
  id: string
): CompanyPage | null {
  const company = companiesOf(state).find((c) => c.asks.has(id))
  if (company === undefined) return null
  const { mine, ahead } = standingAt(state, drafts, today, company)
  // As the record would stand had no job been turned down: what waits or is
  // booked there alone is left out, with nothing here to say so (C1896).
  const open: JobsState = {
    ...state,
    log: state.log.filter(
      (e) => e.type !== "outcome" || e.event !== "rejected"
    ),
  }
  const were = standingAt(open, drafts, today, company)
  const waits = new Set([...mine.map((a) => a.id), ...ahead])
  const leftOut = new Set(
    [...were.mine.map((a) => a.id), ...were.ahead].filter((w) => !waits.has(w))
  )
  const replaced = replacedAsks(state)
  const lastOf = (ask: string): string => {
    const next = replaced.get(ask)
    return next === undefined ? ask : lastOf(next)
  }
  const endingOf = endingsIn(state, today)
  const earlier = asksHere(state, company).flatMap(
    (ask): ReadonlyArray<Earlier> => {
      if (waits.has(ask.id) || leftOut.has(ask.id)) return []
      const ending = endingOf(ask.id)
      if (ending === null) return []
      return ending.how === "replaced" && leftOut.has(lastOf(ask.id))
        ? []
        : [{ ...ask, ending }]
    }
  )
  return { company, day: today, mine, ahead, earlier: earlier.sort(newest) }
}

/** `page`'s earlier asks, and those of it I have answered since it was opened. */
export function earlierNow(
  state: JobsState,
  { company, mine, ahead, earlier }: CompanyPage,
  today: string
): ReadonlyArray<Earlier> {
  const answers = answersOn(state, today)
  const wasOpen = new Set([...mine.map((a) => a.id), ...ahead])
  const since = asksHere(state, company).flatMap(
    (ask): ReadonlyArray<Earlier> => {
      const answer = answers.get(ask.id)
      return !wasOpen.has(ask.id) ||
        answer === undefined ||
        goingThrough(answer)
        ? []
        : [{ ...ask, ending: { how: "answered", answer } }]
    }
  )
  return [...earlier, ...since].sort(newest)
}

const newest = (a: Earlier, b: Earlier): number =>
  b.on.localeCompare(a.on) || b.id.localeCompare(a.id)

/** Each thing `company` asked that was ever mine to answer. */
const asksHere = (
  state: JobsState,
  company: Company
): ReadonlyArray<Omit<Earlier, "ending">> =>
  state.log.flatMap((e) =>
    (e.type === "outcome" || e.type === "mail-waiting") &&
    isYours(e.event) &&
    company.asks.has(e.id)
      ? [
          {
            id: e.id,
            event: e.event,
            kind: stepKindOf(state, e.id),
            on: e.on,
          },
        ]
      : []
  )

/** How each ask ended by `today`, by its id; null while it goes on. */
function endingsIn(
  state: JobsState,
  today: string
): (id: string) => Ending | null {
  const answers = answersOn(state, today)
  const settled = settledSteps(state)
  const over = overAsks(state)
  return (id) => {
    const answer = answers.get(id)
    if (answer !== undefined && !goingThrough(answer))
      return { how: "answered", answer }
    if (over.has(id)) return { how: "replaced" }
    const { state: step } = stepState(null, settled.get(id) ?? null)
    if (step === "lapsed" || step === "done") return { how: step }
    return step === "cancelled" ? { how: "called-off" } : null
  }
}
