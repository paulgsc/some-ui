/**
 * How Clock guesses and how much it plans: policy, kept in code and versioned
 * (C771). A change is a new `version`; CLK11's proposals move these numbers
 * only when the owner accepts one (C1764).
 */
import type { Surface } from "@some-ui/engagement"

import type { Context } from "@/lib/clock/day-kind"
import type { ModeTree, Task } from "@/lib/clock/modes"
import { SEED_TREE } from "@/lib/clock/modes"
import type { PracticeId } from "@/lib/clock/types"

/** An affordance of the registry (`@some-ui/engagement`), as its events name it. */
type Source = {
  readonly pipeline: string
  readonly affordance: string
  readonly surface: Surface
}

/** A context made its own case (C2203): in `context`, `task`'s target or expectation is `minutes`. */
export type Case = {
  readonly task: Task
  readonly context: Context
  readonly as: "target" | "expectation"
  readonly minutes: number
}

export type ClockPolicy = {
  readonly version: number
  /**
   * The owner's tree of modes (#3965, C2398): the seed, or the newest
   * version they saved in Settings (`policyOf`).
   */
  readonly modes: ModeTree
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
  /** How far a later transition can exceed an estimate before Today leaves the intervening time unconfirmed. */
  readonly reviewGraceMinutes: number
  /** A guess shorter than this beside a correction is taken into it. */
  readonly sliverMinutes: number
  /** Today says how long is not said once it reaches this many minutes (CLK3). */
  readonly notSaidLine: number
  /** The affordances whose sittings are each practice (CLK15): each one in the registry, a flow. */
  readonly sources: { readonly [P in PracticeId]: ReadonlyArray<Source> }
  /** A sitting this long or longer, finishing or exercising nothing, counts as stayed. */
  readonly stayedMinutes: number
  /**
   * Practice that fits now (#3933, RD3a; C2351): the least time left in a
   * window for each practice to be offered, and the stops said with an
   * expected end that can hold one.
   */
  readonly offer: {
    readonly minutes: { readonly [P in PracticeId]: number }
    readonly stops: ReadonlyArray<Task>
  }
  /** A sitting put away and come back to within this many minutes is one sitting. */
  readonly rejoinMinutes: number
  /**
   * A task's usual length, as the Now face says it (#3845): the middle of how
   * long it ran when said or recorded over the last `days`, once it was at
   * least `least` times. Learned, never set: routines' targets are the
   * owner's (C2175).
   */
  readonly usual: { readonly days: number; readonly least: number }
  /**
   * A routine's steps (#3845): how long each is meant to take, the owner's
   * target rather than a length Clock learns (owner's ruling: "routines are
   * targets, the rest learns"). A step with none has no target yet.
   */
  readonly targets: Readonly<Partial<Record<Task, number>>>
  /**
   * Contexts made their own case (#3845, C2203). None in code: each is a
   * split the owner accepted, with the number they named (`policyOf`).
   */
  readonly cases: ReadonlyArray<Case>
  /**
   * Routine steps pointed out on the dial as each run of their routine
   * starts (#3845, C2205). None in code: each is a reminder the owner
   * accepted (`policyOf`).
   */
  readonly reminders: ReadonlyArray<Task>
  /** When Clock proposes a reminder: a step left undone on `least` or more of its routine's last `runs` runs. */
  readonly remind: { readonly runs: number; readonly least: number }
  /**
   * When Clock proposes a split: a context with `least` days of a task and
   * other days with as many, whose usual lengths differ by `leastMinutes`
   * or more and by `ratio` or more, the longer against the shorter.
   */
  readonly split: {
    readonly least: number
    readonly leastMinutes: number
    readonly ratio: number
  }
  /** A step said within this many minutes after the one before it is the same run of its routine. */
  readonly routineGapMinutes: number
  /**
   * The gap deck (#3845): what it asks, from the last `days` days only (what a
   * person can still recall), gaps of at least `leastMinutes` in pieces of at
   * most `longestMinutes` (C2182), at most `most` cards; and when it comes back once shown, `apartMinutes` later and up to
   * `spreadMinutes` more, drawn at random (C2181); never as Clock opens,
   * only once the face has shown `settleMinutes` (C2204).
   */
  readonly deck: {
    readonly days: number
    readonly leastMinutes: number
    readonly longestMinutes: number
    readonly most: number
    readonly apartMinutes: number
    readonly spreadMinutes: number
    readonly settleMinutes: number
  }
  /**
   * What an overrun costs (#3845, C2202): a planned slot today starting
   * within `reachMinutes` of now is the one it pushes back.
   */
  readonly cost: { readonly reachMinutes: number }
  /** How Clock learns how far off its guesses run, and when it proposes a move (CLK11). */
  readonly tune: {
    /** A week's bias counts only when it is at least this far off, either way. */
    readonly leastMinutes: number
    /** A proposal moves a number by whole steps of this. */
    readonly stepMinutes: number
    /**
     * Whole weeks in a row a bias must hold, the same way, before Clock asks.
     * Home keeps a tune only with 3 or more (its own floor), so it may rise
     * but not fall below 3 without home's shape moving first.
     */
    readonly weeks: number
    /** Guesses measured in a week before its bias counts. */
    readonly perWeek: number
    /** A span said afterwards this long after it started weighs `recalledWeight`; sooner, it weighs as one said live. */
    readonly freshLag: number
    readonly recalledWeight: number
    /** A night said live that ran longer than this, before the owner said anything else, is not taken as said. */
    readonly longestNight: number
    /** A wake shorter than this between two sleeps leaves them one night, measured by the time asleep. */
    readonly nightWake: number
  }
}

export const CLOCK_POLICY: ClockPolicy = {
  // 2: practice is also counted from the sittings home recorded (CLK15).
  // 3: how far off the guesses run is measured week by week, and a run of
  // weeks proposes a move the owner accepts or declines (CLK11, `tune`).
  // 4: the Now face says how long each task usually runs (`usual`, #3845).
  // 5: the gap deck asks what happened in the stretches not said (`deck`).
  // 6: routines' steps carry targets (`targets`, `routineGapMinutes`).
  // 7: an overrun says what it costs (`cost`).
  // 8: the gap deck waits for the face to settle before it comes (`deck.settleMinutes`).
  // 9: a context can be its own case (`cases`, `split`).
  // 10: a step often left undone can be pointed out (`reminders`, `remind`).
  // 11: Today leaves a stretch unconfirmed only past an estimate's grace (`reviewGraceMinutes`).
  // 12: Now offers practice that fits the time left (`offer`).
  version: 12,
  // The seed until the owner saves a tree of their own (`policyOf`); not a
  // guess, so a tree saved moves no version.
  modes: SEED_TREE,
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
  reviewGraceMinutes: 60,
  sliverMinutes: 30,
  notSaidLine: 30,
  sources: {
    topik: [
      { pipeline: "topik", affordance: "routine-read-aloud", surface: "apk" },
      { pipeline: "topik", affordance: "ready-set", surface: "apk" },
    ],
    "rust-rounds": [
      { pipeline: "rust-rounds", affordance: "card", surface: "apk" },
    ],
    interview: [
      { pipeline: "jobs", affordance: "interview-week", surface: "apk" },
    ],
  },
  // Ten minutes: a third of a read-aloud sitting's thirty (topik's
  // `read-aloud/timing`), five of its screens at their longest. A sitting
  // that long was practice the owner stayed with, even one that never got
  // to an exercise; a shorter one that exercised nothing was a look in.
  stayedMinutes: 10,
  // Five minutes for TOPIK, as the redesign's parked lunch offered (a short
  // reading or a few words); ten for a Rust Rounds card, a stayed sitting;
  // a quarter of an hour to speak an interview answer through. A meal or a
  // break at work is a stop said with an end Clock expects; the drive, work
  // and sleep never are. The owner's to move.
  offer: {
    minutes: { topik: 5, "rust-rounds": 10, interview: 15 },
    stops: ["home/eat", "work/break"],
  },
  // As long as stayed: a pause shorter than a sitting that counts is part of it.
  rejoinMinutes: 10,
  // Four weeks, as a bias is read (`tune.weeks` and more): long enough to
  // hold both kinds of week, short enough to follow a moved habit. Three
  // times: one is a time, two may be the same odd week.
  usual: { days: 28, least: 3 },
  // Suggested, as the v8.5 prototype the owner agreed: half an hour awake in
  // bed, a quarter washing up, ten minutes to dress; five each for teeth,
  // clothes and the bed, twenty to bathe. The owner's to move.
  targets: {
    "home/wake/in-bed": 30,
    "home/wake/wash": 15,
    "home/wake/dress": 10,
    "home/sleep/prepare/teeth": 5,
    "home/sleep/prepare/bathe": 20,
    "home/sleep/prepare/clothes": 5,
    "home/sleep/prepare/bed": 5,
  },
  // An hour: a step done an hour after the last is a new start, not the same run.
  routineGapMinutes: 60,
  cases: [],
  reminders: [],
  // Six runs, about a week of nights; three of them: half, often enough to
  // be a habit rather than an evening.
  remind: { runs: 6, least: 3 },
  // Three days each way: one or two long mornings are mornings, not a case.
  // Half an hour and half as long again: less is within how a length is said
  // ("about an hour"), and a step's few minutes never make a case of noise.
  split: { least: 3, leastMinutes: 30, ratio: 1.5 },
  // Today and yesterday: past that, a stretch not said is past what anyone
  // remembers well, and stays not said. Fifteen minutes, as Today's own
  // gaps (`gaps`), and six cards, a sitting's worth. Three hours a card: a
  // stretch longer than that is seldom one thing. Two hours apart and up to
  // two more: often enough to catch a day, seldom enough not to nag.
  deck: {
    days: 2,
    leastMinutes: 15,
    longestMinutes: 180,
    most: 6,
    apartMinutes: 120,
    spreadMinutes: 120,
    // Two minutes: a look at the time is not interrupted, and a drag down
    // to check again lands on the page (LT2); an owner still there is asked.
    settleMinutes: 2,
  },
  cost: {
    // Half an hour: an overrun that long past the usual is seldom wrapped up
    // in less, and a slot that soon is the next thing it pushes.
    reachMinutes: 30,
  },
  tune: {
    // Half an hour: less than that is within how loosely a time is said
    // ("about eleven"), and a quick pick moves by a quarter of an hour.
    leastMinutes: 30,
    // A quarter of an hour, a quick pick's step: "about 1 h 15 min", never 1 h 13.
    stepMinutes: 15,
    // Three weeks (#3714): one odd week, or two, is a week, not a habit.
    weeks: 3,
    // Two: one night is a night, not the week's.
    perWeek: 2,
    // A day: said the next day, a span is still remembered as it was.
    freshLag: 24 * 60,
    // Said later, half: a memory days old rounds toward the usual.
    recalledWeight: 0.5,
    // Sixteen hours: past it, the next thing said came after a gap nobody said, not at waking.
    longestNight: 16 * 60,
    // An hour: up for the bathroom or a drink and back to bed is the same
    // night, which must not be read as its longer half; up for an hour or
    // more, the night had ended and what follows is a nap.
    nightWake: 60,
  },
}
