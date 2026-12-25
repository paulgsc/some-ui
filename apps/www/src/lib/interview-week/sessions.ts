/**
 * Which session the interview pages play (#3844): the week, or a real step's
 * session ahead of its day. Pure over the sessions this phone holds.
 *
 * - **The week** is the newest week that has opened (`weekOpenNow`), as
 *   before: a step's session never stands in for it.
 * - **A step's sessions** are open until the end of their day, nearest
 *   first; once a step's day has passed its session leaves the list, and
 *   its takes stay where they went.
 * - **A chosen one** (the page's `session`) plays when this phone holds it,
 *   and none does otherwise (OPN1).
 * - **With none chosen**, the week does while open, else the nearest step's,
 *   else the week read back once closed.
 */
import { weekOpenNow } from "@some-ui/core-utils"
import { occasionOf } from "@some-ui/interview-week"

import { isClosed } from "./spec"
import type { HeldInterview } from "./store"

const isStep = ({ week }: HeldInterview): boolean =>
  occasionOf(week).for === "step"

/** The week this phone plays at `at`; null when it holds none. */
export const currentInterview = (
  weeks: ReadonlyArray<HeldInterview>,
  at: number
): HeldInterview | null =>
  weekOpenNow(
    weeks.filter((held) => !isStep(held)),
    ({ week }) => week.opens,
    at
  )

/** Each real step's session still open at `at`, the nearest day first. */
const openSteps = (
  weeks: ReadonlyArray<HeldInterview>,
  at: number
): Array<HeldInterview> =>
  weeks
    .filter(
      (held) => isStep(held) && !isClosed(held.week, new Date(at).toISOString())
    )
    .sort((a, b) => Date.parse(a.week.due) - Date.parse(b.week.due))

/**
 * The session to play at `at`: the one `chosen`, or null when it isn't held
 * (never another in its place, OPN1); with none chosen, the open week, else
 * the nearest step's, else the closed week.
 */
export function sessionToPlay(
  weeks: ReadonlyArray<HeldInterview>,
  at: number,
  chosen: string | null
): HeldInterview | null {
  if (chosen !== null)
    return weeks.find(({ week }) => week.id === chosen) ?? null
  const week = currentInterview(weeks, at)
  const open = week !== null && !isClosed(week.week, new Date(at).toISOString())
  return (open ? week : null) ?? openSteps(weeks, at).at(0) ?? week
}

/** The sessions to offer beside `playing`: the week while open and each open step's, less the one playing. */
export const otherSessions = (
  weeks: ReadonlyArray<HeldInterview>,
  at: number,
  playing: string | null
): Array<HeldInterview> =>
  [currentInterview(weeks, at), ...openSteps(weeks, at)].flatMap((held) =>
    held === null ||
    held.week.id === playing ||
    isClosed(held.week, new Date(at).toISOString())
      ? []
      : [held]
  )
