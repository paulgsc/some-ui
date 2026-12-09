/**
 * A bite about "a game today" (GWB22, C1823): what a bite is said about when
 * the phone knows no game going on, because it has no week (a fresh install,
 * never in reach of home) or only one whose games are all over. Home keeps
 * it and, once it places day bites, places it by time or leaves it
 * unplaced and says why; until then it stays unplaced. Pure.
 *
 * Its ref is the day on the phone's calendar (`day:YYYY-MM-DD`), and it goes
 * with the phone's offset from UTC then (`tz`, minutes east), so home reads
 * the day as the person lived it.
 */
import { DAY_REF_PREFIX } from "@some-ui/soundbites/contract"

import type { Game } from "./feed"

/**
 * How long after its kickoff a game counts as over (policy): longer than
 * any game runs with overtime and delays, so one still being played is
 * never taken for last week's.
 */
export const GAME_OVER_AFTER_MS = 6 * 60 * 60 * 1000

/** The phone's offset from UTC at `at`, in minutes east (UTC+9 is 540). */
export function zoneAt(at: number): number {
  // getTimezoneOffset is minutes west, and -0 is no offset a query says.
  return -new Date(at).getTimezoneOffset() || 0
}

const pad = (value: number): string => String(value).padStart(2, "0")

/** The ref of a bite about a game on the day `now` falls on, `zone` minutes east. */
export function dayRef(now: number, zone: number): string {
  const local = new Date(now + zone * 60_000)
  return `${DAY_REF_PREFIX}${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`
}

/** Whether `ref` names a day, not a game. */
export const isDayRef = (ref: string): boolean => ref.startsWith(DAY_REF_PREFIX)

/**
 * Every game of `games` kicked off long enough before `now` to be over; one
 * whose kickoff doesn't read counts as over, so it never holds a week open.
 */
export function weekOver(games: ReadonlyArray<Game>, now: number): boolean {
  return (
    games.length > 0 &&
    games.every(
      (game) => !(Date.parse(game.kickoff) + GAME_OVER_AFTER_MS > now)
    )
  )
}
