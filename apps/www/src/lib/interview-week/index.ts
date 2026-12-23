/**
 * The interview week's ports on the phone (IW5, paulgsc/some-ui#2936): the
 * weeks home holds and what was sent, in this device's storage (`./store`),
 * the week's takes on a desk of their own (`lib/takes-desk`), the clock and
 * the page. Nothing here reaches the network: the week plays from what is on
 * the phone. Phone-only (`build.paths.ts`).
 *
 * A take waits on this phone until the week is sent (`send: "on-confirm"`),
 * then goes home as a voice note said `of=interview`, named by its line,
 * `<week>:<question>` or `<week>:read:<card>` (IW1;
 * `lib/home-link/voice-out`). A take runs up to 3 minutes (owner,
 * 2026-11-19, C735). No count of its own: only the device's room refuses a take.
 * No set-aside marks: a take here is let go only by the week's Delete, Redo
 * or clean-up before Send, for good, and only while it waits. A take's
 * audio leaves this phone while home keeps it for good, a read's once home
 * holds it and a question's once its week has closed
 * (`lib/home-link/interview-audio`, IA1; #3997), the take staying listed and
 * playing from home after (`audioLeaves`, LG1).
 */
import type { InterviewWeek } from "@some-ui/interview-week"
import { onPageVisibility } from "@some-ui/voice-capture"

import { patternDesk } from "@/lib/takes-desk"
import { browserLocalStorage } from "@/lib/tenant/storage"

import type { InterviewWeekPorts } from "./runtime"
import { otherSessions, sessionToPlay } from "./sessions"
import type { InterviewsStore } from "./store"
import { heldWeeks, TAKES_KEY } from "./store"
import { INTERVIEW_TAKE_LIMITS, INTERVIEW_TAKE_SHAPE } from "./take"

const desk = patternDesk({
  key: TAKES_KEY,
  screen: "interview-week",
  from: null,
  audioLeaves: true,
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

/**
 * The week's ports, with the session `chosen` (a real step's, #3844) or the
 * week open now among those this phone holds (`sessionToPlay`), or null
 * while it holds none; how home is reached is handed in by the route.
 */
export function phoneInterviewPorts(
  reach: Pick<
    InterviewWeekPorts,
    "home" | "homeHolds" | "onHomeHolds" | "homeSent"
  >,
  chosen: string | null = null
): InterviewWeekPorts | null {
  const week = sessionToPlay(phoneInterviews().held().weeks, Date.now(), chosen)
  return week === null
    ? null
    : {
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
      }
}

/** The other sessions this phone holds open now, beside `playing` (#3844). */
export const phoneOtherSessions = (
  playing: string
): ReadonlyArray<InterviewWeek> =>
  otherSessions(phoneInterviews().held().weeks, Date.now(), playing).map(
    ({ week }) => week
  )
