/**
 * What kind of day a day is (#3845, C2203): one base kind, from the shifts
 * around it, and any marks, from what else Clock knows of it. A context is
 * either; what counts as "usual" can depend on one (a split, `splits.ts`).
 * A closed set: a new kind or mark is a member here, which the compiler
 * checks everywhere a context is read. Pure.
 *
 * - **Base:** a workday has a shift; the first day off after a work block
 *   has none, the day before did; any other day is off.
 * - **Marks:** a game day has a game on the schedule; a late night is a day
 *   whose sleep began at or after midnight, as said and holding somewhere
 *   in the day's late hours: a sleep corrected away over all of them marks
 *   nothing.
 */
import type { Observed, World } from "@/lib/clock/observed"
import { checkInEnd, liveFacts, liveNow, observed } from "@/lib/clock/observed"
import type { CheckIn, Day, Minute } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

/** A day's base kind, by the shifts around it. */
type DayBase = "workday" | "first-off" | "off"

/** Something else a day is: on top of its base, any number of them. */
type DayMark = "game-day" | "late-night"

/** A context what is usual can depend on: a base kind or a mark. */
export type Context = DayBase | DayMark

export const CONTEXTS: ReadonlyArray<Context> = [
  "workday",
  "first-off",
  "off",
  "game-day",
  "late-night",
]

/** Whether `v` is a context this phone knows: a record of one it doesn't is read by nothing. */
export const isContext = (v: string): v is Context =>
  CONTEXTS.some((c) => c === v)

export type DayKind = {
  readonly base: DayBase
  readonly marks: ReadonlyArray<DayMark>
}

/** How long past midnight a night's sleep may begin and still be the night before's. */
const LATE_UNTIL = 6 * 60

/**
 * Whether `c` holds anywhere from its start to `until` (the day's late
 * hours): a sleep shortened by a later record still began after midnight,
 * one corrected away over all of them did not. What holds at a minute
 * changes only where a span said afterwards or a recorded session ends, so
 * those are the minutes read, with its start. A sleep said at now holds
 * if it is what Now shows.
 */
function holds(
  c: CheckIn,
  until: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): boolean {
  if (c.from >= world.now) {
    const now = liveNow(world)
    return now.src === "said" && now.checkIn === c
  }
  const end = Math.min(until, checkInEnd(c, world, factAt), world.now)
  const inside = (m: Minute): boolean => m > c.from && m < end
  const breaks = [
    c.from,
    ...world.happened.checkIns.flatMap((o) =>
      o.until !== undefined && inside(o.until) ? [o.until] : []
    ),
    ...world.happened.recorded
      .map((r) => r.from + r.minutes)
      .filter((m) => inside(m)),
  ]
  return breaks.some((m) => {
    const at = observed(m, world, factAt)
    return at?.src === "said" && at.checkIn === c
  })
}

/** `day`'s kind, as Clock knows it in `world`. */
export function dayKindOf(
  day: Day,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): DayKind {
  const { facts, happened } = world
  const base: DayBase =
    facts.shiftOn(day) !== null
      ? "workday"
      : facts.shiftOn(day - 1) !== null
        ? "first-off"
        : "off"
  const start = day * DAY
  const marks: Array<DayMark> = []
  if (facts.games.some((g) => g.kickoff >= start && g.kickoff < start + DAY))
    marks.push("game-day")
  if (
    happened.checkIns.some(
      (c) =>
        c.kind === "sleep" &&
        c.from >= start &&
        c.from < start + LATE_UNTIL &&
        holds(c, start + LATE_UNTIL, world, factAt)
    )
  )
    marks.push("late-night")
  return { base, marks }
}

/** Whether a day of kind `kind` is in `context`. */
export const isIn = (kind: DayKind, context: Context): boolean =>
  kind.base === context || kind.marks.some((m) => m === context)
