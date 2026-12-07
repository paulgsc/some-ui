/**
 * How Clock guesses and how much it plans: policy, kept in code and versioned
 * (C771). A change is a new `version`; CLK11's proposals move these numbers
 * only when the owner accepts one (C1764).
 */
import type { PracticeId } from "@/lib/clock/types"

export type ClockPolicy = {
  readonly version: number
  /** Planned practice: at most `perDay` whole free hours, from `firstHour` to `lastHour` (C1765). */
  readonly dose: {
    readonly perDay: number
    readonly firstHour: number
    readonly lastHour: number
    readonly order: readonly [PracticeId, ...Array<PracticeId>]
  }
  /** Minutes of drive before and after a shift. */
  readonly driveMinutes: number
  readonly sleep: {
    /** Before a work day: asleep this long, up `readyMinutes` before the drive. */
    readonly workdayMinutes: number
    /** Before a day off: asleep this long, up at `offWake`. */
    readonly offMinutes: number
    readonly offWake: number
    readonly readyMinutes: number
  }
  /** After the drive home, this long winding down. */
  readonly windDownMinutes: number
  /** How long Clock takes a game from the schedule to run, kickoff to final whistle. */
  readonly gameMinutes: number
  /** The hours around an event (C1767): a game, an appointment. */
  readonly around: {
    readonly game: { readonly before: number; readonly after: number }
    readonly appointment: {
      readonly before: number
      readonly after: number
      /** Notes that take the whole day, matched as words. */
      readonly wholeDay: ReadonlyArray<string>
      readonly wholeDayFrom: number
      readonly wholeDayUntil: number
    }
  }
  /** Known shows, by weekday (0 is Monday). */
  readonly shows: ReadonlyArray<{
    readonly weekday: number
    readonly from: number
    readonly minutes: number
    readonly label: string
  }>
  /** How long a live check-in runs with nothing after it: sleep before a work day, before a day off, anything else. */
  readonly checkInCap: {
    readonly sleepBeforeWork: number
    readonly sleepBeforeOff: number
    readonly other: number
  }
  /** A guess shorter than this beside a correction is taken into it. */
  readonly sliverMinutes: number
  /** Today says how long is not said once it reaches this many minutes (CLK3). */
  readonly notSaidLine: number
}

export const CLOCK_POLICY: ClockPolicy = {
  version: 1,
  dose: {
    perDay: 2,
    firstHour: 8,
    lastHour: 23,
    order: ["topik", "interview", "rust-rounds"],
  },
  driveMinutes: 30,
  sleep: {
    workdayMinutes: 360,
    offMinutes: 420,
    offWake: 8 * 60,
    readyMinutes: 60,
  },
  windDownMinutes: 60,
  gameMinutes: 195,
  around: {
    game: { before: 120, after: 120 },
    appointment: {
      before: 120,
      after: 120,
      wholeDay: ["doctor", "dentist"],
      wholeDayFrom: 8 * 60,
      wholeDayUntil: 22 * 60,
    },
  },
  shows: [
    { weekday: 2, from: 21 * 60, minutes: 60, label: "The weekly drama" },
  ],
  checkInCap: { sleepBeforeWork: 360, sleepBeforeOff: 480, other: 240 },
  sliverMinutes: 30,
  notSaidLine: 30,
}
