/**
 * The time face's window (#3845, C2137), as the gap deck's faces draw it
 * (C2183): open (the hand is a start, still going), pinned (a start pinned,
 * the hand previewing the end) or closed (both pinned); and the first minute
 * a hand may reach, yesterday's midnight (C2134). Pure. The dial that kept
 * tasks with it on Now gave way to Now's tiles (#3938, C2300).
 */
import type { Minute } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

export type Window =
  | { readonly case: "open"; readonly hand: Minute }
  | { readonly case: "pinned"; readonly start: Minute; readonly hand: Minute }
  | { readonly case: "closed"; readonly start: Minute; readonly end: Minute }

/** The first minute the hand may reach: yesterday's midnight. */
export const earliest = (now: Minute): Minute => (dayOf(now) - 1) * DAY

/** Where the hand is: the end of a closed window. */
export const handOf = (w: Window): Minute =>
  w.case === "closed" ? w.end : w.hand
