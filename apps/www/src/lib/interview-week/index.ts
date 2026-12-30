/**
 * The interview week's ports on the phone (IW5, paulgsc/some-ui#2936): the
 * weeks home holds and what was sent, in this device's storage (`./store`),
 * the week's takes on a desk of their own (`lib/takes-desk`), the clock and
 * the page. Nothing here reaches the network: the week plays from what is on
 * the phone. Phone-only (`build.paths.ts`).
 *
 * A take is held (`send: "on-confirm"`) until a send names it, made as its
 * page is left, or as it is kept with none up (IW20), then goes home as a
 * voice note said `of=interview`, named by its line, `<week>:<question>` or `<week>:read:<card>` (IW1;
 * `lib/home-link/voice-out`). A take runs up to 3 minutes (owner,
 * 2026-11-19, C735). No count of its own: only the device's room refuses a take.
 * No set-aside marks. A take can be deleted only until it goes: home keeps
 * the interview's for good, but one it couldn't hear (C450). A take's
 * audio leaves this phone once home holds it, whatever its week's state, and
 * so does one home let go of itself as the week closed
 * (`lib/home-link/voice-let-go`, LG1; IA2; #4276), the take staying listed
 * and playing from home while home has it.
 */
import type { InterviewWeek } from "@some-ui/interview-week"
import {
  currentTakeOf,
  NO_HOME,
  onPageVisibility,
} from "@some-ui/voice-capture"

import { patternDesk } from "@/lib/takes-desk"
import { browserLocalStorage } from "@/lib/tenant/storage"

import type { InterviewWeekPorts } from "./runtime"
import { createInterviewWeek } from "./runtime"
import { otherSessions, sessionToPlay } from "./sessions"
import { isClosed, itemsOf, sentTakeOf, takeLine } from "./spec"
import type { HeldInterview, InterviewsStore } from "./store"
import { heldWeeks, interviewSent, TAKES_KEY } from "./store"
import { INTERVIEW_TAKE_LIMITS, INTERVIEW_TAKE_SHAPE } from "./take"

const desk = patternDesk({
  key: TAKES_KEY,
  screen: "interview-week",
  from: null,
  dbName: "some-ui.interview-week-takes",
  limits: INTERVIEW_TAKE_LIMITS,
  shape: INTERVIEW_TAKE_SHAPE,
})

/** The week's desk, for the copy home (`lib/home-link/voice-copy`). */
export const interviewDesk = desk

/** Finishes letting go of audio cut short (SWP1), and lets go of a take without any. */
export function sweepInterviewTakes(): void {
  desk.sweep()
}

let weeks: InterviewsStore | null = null

/** The weeks this phone holds, which the interview lane fills from home: one per page load. */
export function phoneInterviews(): InterviewsStore {
  weeks ??= heldWeeks(browserLocalStorage)
  return weeks
}

type Reach = Pick<
  InterviewWeekPorts,
  "home" | "homeHolds" | "onHomeHolds" | "homeSent"
> &
  // Never left out: a page that says so and tells no one leaves it counted (WL1).
  Required<Pick<InterviewWeekPorts, "onLate">>

const portsOf = (week: HeldInterview, reach: Reach): InterviewWeekPorts => ({
  ...reach,
  week,
  takes: desk.phone(),
  storage: browserLocalStorage,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  onVisibility: onPageVisibility,
  every: (ms, tick) => {
    const timer = setInterval(tick, ms)
    return (): void => clearInterval(timer)
  },
})

/** The line of the card whose page is on screen, which holds its take. */
let shownLine: string | null = null

/** Whether a page of `held`'s week is up, which lets its take go itself. */
const isShown = ({ week }: HeldInterview): boolean =>
  shownLine?.startsWith(takeLine(week.id, "")) === true

/**
 * Whether a take of `held`'s week is still to go home; or, while the week is
 * open, a card's take now is in no send, as one a build before IW20 let go
 * alone is. One that another phone's newer take stands over is in none for
 * good (#4049), and has gone.
 */
const hasToGo = ({ week }: HeldInterview): boolean => {
  const takes = desk.phone().takes.getSnapshot()
  const waits = takes.some(
    (take) =>
      take.waits === true && take.answers.startsWith(takeLine(week.id, ""))
  )
  if (waits || isClosed(week, new Date().toISOString())) return waits
  const sends = (interviewSent(browserLocalStorage).list() ?? []).filter(
    (sent) => sent.week === week.id
  )
  return itemsOf(week).some((item) => {
    const now = currentTakeOf(takes, takeLine(week.id, item))
    if (now === null) return false
    return !sends.some((sent) => {
      const named = sentTakeOf(sent, item)
      return (
        named !== null &&
        (named.take === now.id ||
          Date.parse(named.recordedAt) >= Date.parse(now.recordedAt))
      )
    })
  })
}

const idsOf = (weeks: ReadonlyArray<HeldInterview>): ReadonlyArray<string> =>
  weeks.map(({ week }) => week.id)

/** The weeks with a take still to go home, its page up or not: what waits (WOR1). */
export const interviewsToGo = (): ReadonlyArray<string> =>
  idsOf(phoneInterviews().held().weeks.filter(hasToGo))

/** Those with no page up, which a run lets go: for the Jobs lane's `revision`. */
export const interviewsWaiting = (): ReadonlyArray<string> =>
  idsOf(
    phoneInterviews()
      .held()
      .weeks.filter((held) => !isShown(held) && hasToGo(held))
  )

/**
 * Lets go home each take no page of its week let go (IW20): one kept after
 * the page was left, or just before the app was closed.
 */
export function sendWaitingInterviews(): void {
  for (const held of phoneInterviews().held().weeks) {
    if (isShown(held) || !hasToGo(held)) continue
    createInterviewWeek(
      portsOf(held, {
        home: NO_HOME,
        homeHolds: () => "unread",
        onHomeHolds: () => (): void => undefined,
        onLate: () => undefined,
      })
    ).catchUp()
  }
}

/**
 * The week's ports, with the session `chosen` (a real step's, #3844) or the
 * week open now among those this phone holds (`sessionToPlay`), or null
 * while it holds none, or not the one chosen; how home is reached is handed in by the route.
 */
export function phoneInterviewPorts(
  reach: Reach,
  chosen: string | null = null
): InterviewWeekPorts | null {
  const week = sessionToPlay(phoneInterviews().held().weeks, Date.now(), chosen)
  return week === null
    ? null
    : {
        ...portsOf(week, reach),
        onShown: (item): void => {
          shownLine = item === null ? null : takeLine(week.week.id, item)
        },
      }
}

/** The other sessions this phone holds open now, beside `playing` (#3844). */
export const phoneOtherSessions = (
  playing: string | null
): ReadonlyArray<InterviewWeek> =>
  otherSessions(phoneInterviews().held().weeks, Date.now(), playing).map(
    ({ week }) => week
  )
