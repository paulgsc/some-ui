/**
 * The owner's day said aloud for Clock (CLK9, #3712), on the phone: a desk
 * of takes on the take pattern (`lib/takes-desk`'s `patternDesk`), each take's
 * line the ISO date it is about, at most two minutes each. Each goes home as
 * a voice note of kind `day` whose ref is that date (paulgsc/server#1407), by
 * the voice lane, so a day said with home out of reach is kept here until
 * home has it. Home reads what it heard into rows (`GET
 * /voice-notes/:id/day`, `lib/home-link/day-heard`), and only the owner's tick
 * keeps any of them as Clock records. It has no Let go: the take is the
 * owner's words, and home keeps it. Phone-only (`build.paths.ts`).
 */
import { ONE_TAKE } from "@some-ui/voice-capture"

import { patternDesk, patternPort } from "@/lib/takes-desk"

import { DAY_TAKE_MAX_MS, DAY_TAKES_MAX } from "./budget"

export type { Take as DayTake } from "@/lib/takes-desk"

const desk = patternDesk({
  key: "some-ui:day-takes",
  screen: "clock.today",
  from: null,
  dbName: "some-ui.day-takes",
  limits: { max: DAY_TAKES_MAX, maxMs: DAY_TAKE_MAX_MS },
  // No Let go: the take is the owner's words, and home keeps it as said.
  shape: { takes: ONE_TAKE.takes, play: ONE_TAKE.play, letGo: "none" },
})

export const sweepDayTakes = desk.sweep
/** The desk, for the copy home (`lib/home-link/voice-copy`). */
export const dayTakesDesk = desk

let port: ReturnType<typeof patternPort> | null = null

/** The phone's days said for Clock, as Clock's Today takes them. */
export function phoneDayTakes(): ReturnType<typeof patternPort> {
  port ??= patternPort(desk)
  return port
}
