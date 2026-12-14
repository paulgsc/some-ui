/**
 * A week as Clock's Week tab draws it (#3708, CLK5): seven days of 24 hours,
 * each hour what Today's timeline shows at its middle (`blocksOf`), so the
 * two never disagree. Solid is what happened or is fixed, hatched a guess,
 * and practice is coloured. Pure.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import { dayView } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import type { ClockPolicy } from "@/lib/clock/policy"
import { sessionsOn } from "@/lib/clock/reckon"
import type { Day, Minute } from "@/lib/clock/types"
import { DAY, dayOf, weekday } from "@/lib/clock/types"

/** How an hour is drawn: the key names each. */
export type Look =
  /** Practice done: said, or recorded by the app. */
  | "practice"
  /** Anything else the owner said happened. */
  | "said"
  /** A fact: a shift, the drive, a game, an appointment. */
  | "fact"
  /** Clock's guess, ahead of now. */
  | "guess"
  /** Practice planned, ahead of now. */
  | "planned"
  /** Planned practice the owner skipped. */
  | "skipped"
  /** Before now, and nothing said. */
  | "not-said"
  /** Ahead of now, and nothing planned or guessed. */
  | "free"

export const LOOKS: ReadonlyArray<Look> = [
  "practice",
  "said",
  "fact",
  "guess",
  "planned",
  "skipped",
  "not-said",
  "free",
]

export type Hour = {
  readonly from: Minute
  readonly look: Look
  /** What the hour holds at its middle, as Today's timeline says it. */
  readonly block: Block
  /** A practice session started in this hour. */
  readonly session: boolean
  /** The hour now falls in. */
  readonly now: boolean
}

export type WeekDay = { readonly day: Day; readonly hours: ReadonlyArray<Hour> }

function lookOf(block: Block): Look {
  switch (block.source) {
    case "said":
    case "recorded": {
      return block.kind === "practice" ? "practice" : "said"
    }
    case "timesheet":
    case "corrected":
    case "shift":
    case "schedule":
    case "event":
    case "alarm": {
      return "fact"
    }
    case "guess":
    case "planned":
    case "skipped":
    case "not-said":
    case "free": {
      return block.source
    }
    default: {
      return assertNever(block.source)
    }
  }
}

/** The Monday that starts the week `offset` weeks from the one holding `today`. */
export const weekStart = (today: Day, offset: number): Day =>
  today - weekday(today) + 7 * offset

/** The week starting `start`, as Clock knows it at `now`. */
export function weekOf(
  start: Day,
  known: Known,
  now: Minute,
  policy: ClockPolicy
): ReadonlyArray<WeekDay> {
  return Array.from({ length: 7 }, (_, i): WeekDay => {
    const day = start + i
    const view = dayView(day, known, now, policy)
    const blocks = blocksOf(view)
    // Only sessions still in force: a practice check-in said over since is not one.
    const starts = sessionsOn(day, view.world).map((x) => x.from)
    const hours = Array.from({ length: 24 }, (_, h): Hour => {
      const from = day * DAY + h * 60
      const middle = from + 30
      const block =
        blocks.find((b) => b.from <= middle && middle < b.until) ??
        blocks.at(-1)
      if (block === undefined) throw new Error("a day has blocks")
      return {
        from,
        look: lookOf(block),
        block,
        session: starts.some((m) => m >= from && m < from + 60),
        now: dayOf(now) === day && now >= from && now < from + 60,
      }
    })
    return { day, hours }
  })
}
