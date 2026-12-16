/**
 * Clock's state as closed types (#3703, CLK1). Time is whole minutes from a
 * fixed local midnight (`Minute`); a day is `Math.floor(minute / DAY)`.
 * Whole minutes, never fractional hours: a time picked from a list must equal
 * the time saved, or a quick pick ("1 h ago") lands on no option at all.
 */

import type { Context } from "@/lib/clock/day-kind"
import type { Task } from "@/lib/clock/modes"
import type { SensedSpans } from "@/lib/clock/sensors"

export const DAY = 1440
/** The plan's resolution. */
export const STEP = 5
export const STEPS = DAY / STEP

export type Minute = number
export type Day = number

/** A half-open span of time, `[from, until)`. */
export type Span = { readonly from: Minute; readonly until: Minute }

export const covers = (span: Span, m: Minute): boolean =>
  m >= span.from && m < span.until

export const dayOf = (m: Minute): Day => Math.floor(m / DAY)

/** 0 is Monday: the epoch's day 0 is a Monday. */
export const weekday = (day: Day): number => ((day % 7) + 7) % 7

/** What the owner can say they were doing: a closed set of buckets, with free text only in a note. */
export const KINDS = [
  "sleep",
  "work",
  "drive",
  "leisure",
  "rest",
  "appointment",
  "practice",
  "other",
  "unknown",
] as const

export type Kind = (typeof KINDS)[number]

/** The practice Clock plans. */
/** Every practice Clock plans, in the order it names them. */
export const PRACTICES = ["topik", "rust-rounds", "interview"] as const

export type PracticeId = (typeof PRACTICES)[number]

/**
 * How far a recorded session got, as the practice app reports it. A sitting
 * only opened, shorter than the policy's stayed minutes, is no practice
 * (C1861), so it is never a recorded session.
 */
export type Reached = "stayed" | "exercised" | "finished"

/** A shift from the timesheet photo, or the owner's correction of one day. */
export type Shift = Span & { readonly source: "timesheet" | "corrected" }

/** An appointment Clock guesses around, or an errand that takes only its own time. */
export type ClockEvent = Span & {
  readonly id: string
  readonly kind: "appointment" | "errand"
  readonly note: string
}

/** A game from the schedule: its kickoff, and how long a game runs. */
export type Game = {
  readonly id: string
  /** What the day calls it, as the schedule names the sides: "SEA at SF". */
  readonly label: string
  readonly kickoff: Minute
  readonly minutes: number
}

/** What Clock knows for a stretch of days. */
export type Facts = {
  /** The shift on a day, or null for a day off. */
  readonly shiftOn: (day: Day) => Shift | null
  /** The minute an alarm was set to wake the owner on a day, or null (`./alarm`). */
  readonly alarmOn: (day: Day) => Minute | null
  readonly events: ReadonlyArray<ClockEvent>
  readonly games: ReadonlyArray<Game>
}

/** A session a practice app recorded. The app's own record, so Clock never edits it. */
export type Recorded = {
  readonly from: Minute
  /** How long so far: a session still running reports the minutes up to now. */
  readonly minutes: number
  readonly practice: PracticeId
  readonly reached: Reached
  /**
   * Reported while still under way, so it runs through now. A sitting home
   * recorded never is: it is read from where it was left.
   */
  readonly running?: true
}

/**
 * What the owner said. Live (no `until`) when said as it happens, and it runs
 * until something ends it; recalled (`until` set) when said afterwards about a
 * span. `seq` orders two entries made at the same `recordedAt`.
 */
export type CheckIn = {
  readonly from: Minute
  readonly until?: Minute
  readonly kind: Kind
  /** Set when `kind` is `practice`: which one. */
  readonly practice?: PracticeId
  readonly note?: string
  /** How it was said: tapped, typed or spoken on a sheet, or dialled (#3845). */
  readonly via: Via | "dial"
  readonly recordedAt: Minute
  readonly seq: number
  /** The task dialled, when it was (`via: "dial"`): `kind` is its `ModeTree.kindOf`. */
  readonly mode?: Task
  /** The saying this one corrects (#3932, CLE1): it no longer holds, and this one does in its place. */
  readonly replaces?: SaidAt
  /**
   * Set by the fold, never kept: on a correction, the first saying of its
   * line of corrections. Two editors of one entry edit the same line, however
   * many times it was corrected between them (CLE1).
   */
  readonly line?: SaidAt
  /**
   * Set by the fold, never kept: on an ended correction of something said as
   * it happened, the start and order of its entry's newest version saved
   * before it that was still going, on any branch of its line. It still began live, so it ends exactly the
   * reports that start was ending (each said going before it): at its own
   * start when that comes after the report's, else where that start was. A
   * correction never revives what a live start ended (CLE1).
   */
  readonly startedLive?: { readonly from: Minute; readonly seq: number }
}

/**
 * A saying's own place in what was said: the minute it was kept and its order
 * (`seq`, one count over every check-in and task dialled on the phone), as
 * each check-in and task dialled carries them. A correction names the saying
 * it replaces by these (#3932).
 */
export type SaidAt = { readonly recordedAt: Minute; readonly seq: number }

/** How a check-in record was said on a sheet. */
export type Via = "tap" | "text" | "voice"

/** Planned practice the owner skipped, and why, in their words or a chosen reason. */
export type Skip = {
  /** The planned hour's first minute. */
  readonly hour: Minute
  readonly practice: PracticeId
  readonly why: string
}

/** Everything recorded about what happened. Only ever added to. */
export type Happened = {
  readonly recorded: ReadonlyArray<Recorded>
  readonly checkIns: ReadonlyArray<CheckIn>
  readonly skips: ReadonlyArray<Skip>
  /** Guesses a correction contradicted (`around`), no longer shown as Clock's guess. */
  readonly dropped: ReadonlyArray<Span>
  /** Stretches the phone sensed each place in (C2133, C2240): where the owner was, never what they said. */
  readonly sensed: SensedSpans
  /** A routine's steps marked with no time of their own: done, or skipped (#3845, C2187). */
  readonly marks: ReadonlyArray<StepMark>
  /** Stretches of use on the owner's phones, by the minutes each app was in front (C2256), by start. */
  readonly phoneUse: ReadonlyArray<PhoneUse>
}

/** A stretch of use on one of the owner's phones: each app's whole minutes in front, the most used first. */
export type PhoneUse = Span & {
  readonly apps: ReadonlyArray<{
    readonly name: string
    readonly minutes: number
  }>
}

/**
 * A routine step marked without a time (#3845): done with no time of its
 * own, or skipped. `routine` is the minute its run started, which ties it to
 * that run; a later mark of the same step and run is what holds.
 */
export type StepMark = {
  readonly task: Task
  readonly routine: Minute
  readonly mark: "done" | "skipped"
  readonly why?: string
  readonly recordedAt: Minute
  readonly seq: number
}

/**
 * A context made its own case for a task, as Clock proposes it (#3845,
 * C2203): in `context`, `task` runs about `usual` minutes against `otherwise`
 * on other days, long on `seen` of the last `ofDays` such days. `as` says
 * what the case sets: a routine step's target, or a learned task's
 * expectation; `minutes` is the number, the owner's to name.
 */
export type SplitProposal = {
  readonly of: "split"
  readonly task: Task
  readonly context: Context
  readonly as: "target" | "expectation"
  readonly minutes: number
  readonly usual: number
  readonly otherwise: number
  readonly seen: number
  readonly ofDays: number
}

/**
 * A routine step left undone on `missed` of the last `ofRuns` runs of its
 * routine, to be pointed out on the dial as each run starts (#3845).
 */
export type RemindProposal = {
  readonly of: "remind"
  readonly task: Task
  readonly missed: number
  readonly ofRuns: number
}

/**
 * The owner's answer to a split or a reminder (C2203): accepted, it is acted
 * on; declined, it keeps the same proposal from being asked again a while.
 * `policy` is `CLOCK_POLICY.version` when it was said; `seq` orders it after
 * everything said before it.
 */
export type PlanAnswer = (SplitProposal | RemindProposal) & {
  readonly decision: "accepted" | "declined"
  readonly policy: number
  readonly recordedAt: Minute
  readonly seq: number
}

/** Which predictor a guess came from: the closed set whose bias is kept (CLK11). */
export type PredictorId = "sleep" | "windDown" | "around" | "shows"

/**
 * What the owner said to a proposal to move one of a guess's numbers (CLK11):
 * `param` is the policy's path to it ("sleep.workdayMinutes"), `from` the
 * number Clock guessed with then and `to` the one proposed, `bias` how far
 * off the guess ran over `weeks` weeks, in the number's own unit. Accepted,
 * it sets the number; declined, it only keeps the same proposal from being
 * asked again (`propose.ts`).
 */
export type Tune = {
  readonly predictor: PredictorId
  readonly param: string
  readonly from: number
  readonly to: number
  /** The policy's version when it was said (`CLOCK_POLICY.version`). */
  readonly policy: number
  readonly weeks: number
  readonly bias: number
  readonly decision: "accepted" | "declined"
}

/** One five-minute step of a day's plan. */
export type Cell =
  | null
  | {
      readonly k: "fact"
      readonly kind: Kind
      readonly label: string
      readonly source:
        | "timesheet"
        | "corrected"
        | "shift"
        | "schedule"
        | "event"
        /** The alarm set to wake the owner (`./alarm`). */
        | "alarm"
    }
  | {
      readonly k: "guess"
      readonly kind: Kind
      readonly label: string
      readonly predictor: PredictorId
    }
  | { readonly k: "planned"; readonly practice: PracticeId }

/** A day's plan: `STEPS` cells. */
export type DayPlan = ReadonlyArray<Cell>

/** A plan as made at a moment and kept: the day's hypothesis (C1750). */
export type PlanVersion = {
  readonly day: Day
  readonly v: number
  readonly madeAt: Minute
  readonly cells: DayPlan
}
