/**
 * What Clock says (#3706, CLK3): every word its screens show, in one pure
 * table (CLAUDE.md, "State in the person's terms"). Where a block came from
 * is said as the owner knows it ("You said", "From your timesheet"), never
 * as the model's names for it.
 */
import { assertNever, counted, timeOfDay } from "@some-ui/core-utils"

import type { Change } from "@/lib/clock/correct"
import type { Cost, Owed } from "@/lib/clock/cost"
import type { Context } from "@/lib/clock/day-kind"
import type { Card } from "@/lib/clock/deck"
import type { Effect } from "@/lib/clock/facts"
import type { Mode, Place } from "@/lib/clock/modes"
import { parentOf } from "@/lib/clock/modes"
import type { LayerSource, Role, Why } from "@/lib/clock/now-say"
import type { Case, ClockPolicy } from "@/lib/clock/policy"
import type { TuneProposal } from "@/lib/clock/propose"
import type { SensedPlace } from "@/lib/clock/sensors"
import type { TunedParam } from "@/lib/clock/tune"
import type {
  CheckIn,
  Kind,
  Minute,
  PracticeId,
  PredictorId,
  RemindProposal,
  SplitProposal,
} from "@/lib/clock/types"
import type { Look } from "@/lib/clock/week"

const KINDS: Readonly<Record<Kind, string>> = {
  sleep: "Sleep",
  work: "Work",
  drive: "Drive",
  leisure: "Leisure",
  rest: "Rest",
  appointment: "Appointment",
  practice: "Practice",
  other: "Something else",
  unknown: "Don't remember",
}

const PRACTICES: Readonly<Record<PracticeId, string>> = {
  topik: "TOPIK",
  "rust-rounds": "Rust Rounds",
  interview: "Interview",
}

/** Where a block came from, as its tag says it. */
export type Source =
  | "said"
  | "recorded"
  | "timesheet"
  | "corrected"
  | "shift"
  | "schedule"
  | "event"
  | "alarm"
  | "guess"
  | "planned"
  | "skipped"
  | "not-said"

const SOURCES: Readonly<Record<Source, string>> = {
  said: "You said",
  recorded: "Recorded by the app",
  timesheet: "From your timesheet",
  corrected: "As you corrected it",
  shift: "From your shift",
  schedule: "From the NFL schedule",
  event: "From what you added",
  alarm: "From your alarm",
  guess: "Clock's guess",
  planned: "Planned practice",
  skipped: "You skipped it",
  "not-said": "Not said",
}

/** Why the phone didn't keep a record (`keepClockRecord`). */
export type Refusal = "full" | "unwritable" | "too-long" | "malformed" | "taken"

const REFUSED: Readonly<Record<Refusal, string>> = {
  full: "This phone keeps no more of what you tell Clock. What you typed is still here.",
  unwritable:
    "This phone couldn't save it just now. What you typed is still here: try Save again.",
  "too-long":
    "That note is longer than Clock keeps. Shorten it and save again.",
  malformed: "Clock couldn't keep that as it is. What you typed is still here.",
  taken:
    "Clock couldn't keep it just now. What you typed is still here: try Save again.",
}

const LOOK_WORDS: Readonly<Record<Look, string>> = {
  practice: "Practice done",
  said: "What you said",
  fact: "Fixed: a shift, the drive, a game, an appointment",
  guess: "Clock's guess",
  planned: "Practice planned",
  skipped: "Skipped",
  "not-said": "Not said",
  free: "Free",
}

const lower = (text: string): string =>
  text.charAt(0).toLowerCase() + text.slice(1)

/** What was said, by its practice when it is practice. */
const saidAs = (kind: Kind, practice: PracticeId | undefined): string =>
  practice === undefined ? KINDS[kind] : PRACTICES[practice]

/** One thing a correction changes, as its preview says it before Save, its times as `timeOf` writes them. */
function change(c: Change, timeOf: (m: Minute) => string): string {
  switch (c.k) {
    case "empty": {
      return "The end has to be after the start."
    }
    case "shift": {
      return `This corrects the day's shift to ${timeOf(c.span.from)}–${timeOf(c.span.until)}.`
    }
    case "stays": {
      return `${PRACTICES[c.practice]} at ${timeOf(c.from)} stays as the app recorded it.`
    }
    case "replaces": {
      const what =
        c.was.mode === undefined
          ? saidAs(c.was.kind, c.was.practice)
          : CLOCK_WORDS.dial.mode(c.was.mode)
      return `This replaces ${what} from ${timeOf(c.overlap.from)} to ${timeOf(c.overlap.until)}.`
    }
    case "covers": {
      return `This covers ${c.fact.label} for these times (${lower(SOURCES[c.fact.source])}).`
    }
    case "drops": {
      return `Clock's guess of ${lower(c.guess.label)} ${timeOf(c.guess.from)}–${timeOf(c.guess.until)} is dropped, since you gave the ${c.guess.side === "after" ? "end" : "start"}.`
    }
    case "takes-in": {
      return `The ${length(c.guess.until - c.guess.from)} of ${lower(c.guess.label)} left ${c.guess.side} it is taken in.`
    }
    default: {
      return assertNever(c)
    }
  }
}

/** What adding an appointment or errand does to its day, as the sheet says it before Add. */
function effect(e: Effect, timeOf: (m: Minute) => string): string {
  switch (e.k) {
    case "empty": {
      return "The end has to be after the start."
    }
    case "covers-shift": {
      return "It takes the whole shift: Clock counts no work then. Correct the shift if that's not right."
    }
    case "work-after": {
      return `The shift starts after it, at ${timeOf(e.at)}.`
    }
    case "work-stops": {
      return e.resumes === null
        ? `The shift stops at ${timeOf(e.at)}. Correct the shift if that's not right.`
        : `The shift stops at ${timeOf(e.at)} and picks up again at ${timeOf(e.resumes)}. Correct the shift if you're not going back.`
    }
    case "whole-day": {
      return `Clock will guess the rest of that day (${timeOf(e.span.from)}–${timeOf(e.span.until)}) is taken, so it plans no practice then.`
    }
    case "around": {
      return e.before === e.after
        ? `Clock will guess about ${length(e.before)} either side is taken.`
        : `Clock will guess about ${length(e.before)} before and ${length(e.after)} after are taken.`
    }
    case "errand": {
      return "An errand takes just its own time: Clock guesses nothing around it."
    }
    default: {
      return assertNever(e)
    }
  }
}

/** Each guess Clock makes, named, with its rule as the policy sets it now. */
function guesses(
  p: ClockPolicy,
  timeOf: (m: Minute) => string
): ReadonlyArray<{
  readonly predictor: PredictorId
  readonly name: string
  readonly rule: string
}> {
  const appt = p.around.appointment
  const weekdays = [
    "Mondays",
    "Tuesdays",
    "Wednesdays",
    "Thursdays",
    "Fridays",
    "Saturdays",
    "Sundays",
  ]
  return [
    {
      predictor: "sleep",
      name: "How long you sleep",
      rule: `${length(p.sleep.workdayMinutes)} before a work day, ${length(p.sleep.offMinutes)} before a day off`,
    },
    {
      predictor: "windDown",
      name: "Winding down after work",
      rule: `${length(p.windDownMinutes)} after you get home from a shift`,
    },
    {
      predictor: "around",
      name: "Around games and appointments",
      rule: `Games: ${length(p.around.game.before)} before and ${length(p.around.game.after)} after. Appointments: ${length(appt.before)} either side, or the whole day for a ${appt.wholeDay.join(" or ")}`,
    },
    {
      predictor: "shows",
      name: "Shows you watch",
      rule:
        p.shows.length === 0
          ? "None"
          : p.shows
              .map(
                (s) =>
                  `${s.label}, ${weekdays[s.weekday] ?? ""} at ${timeOf(s.from)}`
              )
              .join("; "),
    },
  ]
}

/** How far off one number ran, `by` minutes either way, as a sentence about the owner (CLK11). */
function ranOff(param: TunedParam, by: number): string {
  const x = length(Math.abs(by))
  const more = by > 0
  switch (param) {
    case "sleep.workdayMinutes": {
      return `You sleep about ${x} ${more ? "more" : "less"} than guessed before work days`
    }
    case "sleep.offMinutes": {
      return `You sleep about ${x} ${more ? "more" : "less"} than guessed before days off`
    }
    case "sleep.offWake": {
      return `You get up about ${x} ${more ? "later" : "earlier"} than guessed on days off`
    }
    case "windDownMinutes": {
      return `You wind down about ${x} ${more ? "longer" : "less"} than guessed after work`
    }
    default: {
      return assertNever(param)
    }
  }
}

/** What one number is, at `value`, as Clock would guess it. */
function guessedAs(
  param: TunedParam,
  value: number,
  timeOf: (m: Minute) => string
): string {
  switch (param) {
    case "sleep.workdayMinutes": {
      return `${length(value)} of sleep before work days`
    }
    case "sleep.offMinutes": {
      return `${length(value)} of sleep before days off`
    }
    case "sleep.offWake": {
      return `getting up at ${timeOf(value)} on days off`
    }
    case "windDownMinutes": {
      return `${length(value)} winding down after work`
    }
    default: {
      return assertNever(param)
    }
  }
}

/** Each number, named as Facts says how close it ran. */
const NEAR: Readonly<Record<TunedParam, string>> = {
  "sleep.workdayMinutes": "Sleep before work days",
  "sleep.offMinutes": "Sleep before days off",
  "sleep.offWake": "Getting up on days off",
  windDownMinutes: "Winding down",
}

/** How close one number ran lately, as Facts says it under its guess. */
function lately(param: TunedParam, by: number | null, least: number): string {
  if (by === null) return `${NEAR[param]}: not enough said lately to tell.`
  if (Math.abs(by) < least) return `${NEAR[param]}: close to the guess lately.`
  return `Lately: ${lower(ranOff(param, by))}.`
}

/** How long, as the owner reads it: "4 h", "45 min", "1 h 30 min". */
function length(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${String(m)} min`
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`
}

/** Each mode's name (#3845): what the legend says, and a glyph's label for a screen reader. */
const MODE_NAMES: Readonly<Record<Mode, string>> = {
  home: "Home",
  "home/wake": "Getting up",
  "home/wake/in-bed": "Awake in bed",
  "home/wake/wash": "Washing up",
  "home/wake/dress": "Getting dressed",
  "home/eat": "Eating",
  "home/study": "Studying",
  "home/study/topik": "TOPIK",
  "home/study/rust-rounds": "Rust Rounds",
  "home/study/interview": "Interview prep",
  "home/leisure": "Leisure",
  "home/clean": "Cleaning",
  "home/wind-down": "Winding down",
  "home/sleep": "Sleep",
  "home/sleep/prepare": "Getting ready for bed",
  "home/sleep/prepare/teeth": "Brushing teeth",
  "home/sleep/prepare/bathe": "Bathing",
  "home/sleep/prepare/clothes": "Setting out clothes",
  "home/sleep/prepare/bed": "Making the bed",
  "home/sleep/asleep": "Asleep",
  car: "Driving",
  work: "Work",
  "work/working": "Working",
  "work/break": "A break",
  out: "Out",
  "out/appointment": "An appointment",
  "out/errand": "An errand",
  "out/leisure": "Out for fun",
}

const modeName = (mode: Mode): string => MODE_NAMES[mode]

/** Where the owner is, as the Now face's header says it. */
const AT_PLACE: Readonly<Record<Place, string>> = {
  home: "At home",
  car: "In the car",
  work: "At work",
  out: "Out",
}

/** A mode's path above it, as the legend's subtitle: "Home › Studying". */
function pathAbove(mode: Mode): string {
  const parts: Array<string> = []
  for (let up = parentOf(mode); up !== null; up = parentOf(up))
    parts.unshift(MODE_NAMES[up])
  return parts.join(" › ")
}

/** What the week's plan asks for, as a squeeze names it (C2202). */
const OWED = { practice: "practice" } as const satisfies Readonly<
  Record<Owed, string>
>

/** The routine a step is of, or the step itself. */
const parentOrSelf = (mode: Mode): Mode => parentOf(mode) ?? mode

/** What each kind of gap deck card asks, for its chip. */
const CHIP = {
  unsaid: "not said",
  stuck: "still running?",
  unended: "when did you leave?",
} as const satisfies Readonly<Record<Card["kind"], string>>

/** Being at each place the phone senses, for a card's question. */
const SENSED_IN: Readonly<Record<SensedPlace, string>> = {
  home: "At home",
  car: "In your car",
}

/** Each place the phone senses, as one leaves it. */
const SENSED_LEFT: Readonly<Record<SensedPlace, string>> = {
  home: "home",
  car: "your car",
}

/** Where the phone was, for each place it senses. */
const SENSED_WHERE: Readonly<Record<SensedPlace, string>> = {
  home: "on home's network",
  car: "connected to your car's Bluetooth",
}

/** Each kind of day, as a phrase that follows a task (C2203). */
const CONTEXT_NAMES = {
  workday: "on workdays",
  "first-off": "on the first day off after a work block",
  off: "on days off",
  "game-day": "on game days",
  "late-night": "after a late night",
} as const satisfies Readonly<Record<Context, string>>

export const CLOCK_WORDS = {
  /** The wing's name and what you come in for. */
  wing: {
    name: "Clock",
    job: "Your day as Clock guessed it, the practice it planned, and what happened",
  },
  kind: (kind: Kind): string => KINDS[kind],
  practice: (practice: PracticeId): string => PRACTICES[practice],
  practices: [
    "topik",
    "rust-rounds",
    "interview",
  ] as const satisfies ReadonlyArray<PracticeId>,
  source: (source: Source): string => SOURCES[source],
  length,
  day: {
    today: "Today",
    yesterday: "Yesterday",
    tomorrow: "Tomorrow",
    pagerLabel: "days",
  },
  /** Today's Now face (#3845): the task under way on its ring. */
  /** Now, prediction-first (#3938): Clock proposes, the owner fixes the first wrong piece and says when. */
  now: {
    title: "What are you doing?",
    /** Something said, by name: its task, its practice, or its kind. */
    what: (c: CheckIn): string =>
      c.mode !== undefined
        ? modeName(c.mode)
        : c.practice !== undefined
          ? PRACTICES[c.practice]
          : KINDS[c.kind],
    recorded: "Recorded",
    notSaved: "Not saved",
    youSaid: "You said",
    suggestion: "Clock's suggestion",
    underWay: "Under way",
    nowAt: (at: string): string => `Now · ${at}`,
    tapWrong: "Tap only the piece that's wrong.",
    inToday: (at: string): string => `Started ${at}. This is in the Timesheet.`,
    role: {
      place: "Place",
      kind: "Kind",
      routine: "Routine",
      step: "Step",
      activity: "Activity",
    } as const satisfies Readonly<Record<Role, string>>,
    /** A layer's source, as its tile says it. */
    source: {
      sensed: "Sensed",
      guessed: "Clock guessed",
      changed: "You changed",
    } as const satisfies Readonly<Record<LayerSource, string>>,
    /** A layer's name: a place by where it is ("In the car", never "Driving"), the rest by the tree's. */
    layer: (mode: Mode, role: Role): string =>
      role === "place" && mode === "car" ? "In the car" : modeName(mode),
    tile: (role: string, what: string, source: string): string =>
      `${role}: ${what}, ${source}`,
    expected: "Expected duration",
    expectedEnd: "Expected end",
    about: (minutes: number): string => `About ${length(minutes)} · estimate`,
    around: (at: string): string => `Around ${at} · estimate`,
    noUsual: "No usual length yet",
    left: (minutes: number, of: "target" | "usual"): string =>
      `${length(minutes)} left of the ${of}`,
    calm: (of: "target" | "usual"): string =>
      of === "target"
        ? "Past the target · nothing waits on it"
        : "Longer than usual · nothing waits on it",
    /** Past it, and why going on costs: the slot it pushes back, or the week it squeezes (C2202). */
    costly: (of: "target" | "usual", cost: Cost): string =>
      `${of === "target" ? "Past the target" : "Longer than usual"} · ${
        cost.k === "slot"
          ? `Pushing ${PRACTICES[cost.slot.practice]} back`
          : `Squeezing the week's ${OWED[cost.of]}`
      }`,
    saveStart: "Save start time",
    startNow: "Now",
    ago: (minutes: number): string => `${String(minutes)} min ago`,
    otherTime: "Other time…",
    /** A quick start, as a screen reader says it. */
    quickAt: (what: string, at: string): string => `${what}, ${at}`,
    why: "Why this guess?",
    /** What a proposal came from. */
    basis: (basis: Why): string => {
      switch (basis.k) {
        case "changed": {
          return `You changed Clock's guess, ${modeName(basis.was)}. ${CLOCK_WORDS.now.basis(basis.why)}`
        }
        case "plan": {
          return basis.source === "planned"
            ? `Today's plan has this practice from ${timeOfDay(basis.from)}.`
            : `Today's plan guesses this from ${timeOfDay(basis.from)}.`
        }
        case "fact": {
          return `${basis.label} began at ${timeOfDay(basis.since)}, after what you last said.`
        }
        case "routine": {
          return `It's the next step of ${modeName(basis.routine)}.`
        }
        case "after": {
          return `It comes after ${modeName(basis.task)} in Clock's usual order.`
        }
        case "place": {
          return `Your phone is ${SENSED_WHERE[basis.place]}. Only the place is sensed; the rest is a guess.`
        }
        case "none": {
          return "Clock has nothing to go on yet, so it starts at the top of its list."
        }
        default: {
          return assertNever(basis)
        }
      }
    },
    guessOnly: "It's a guess until you save it.",
    sensedNow: (place: SensedPlace): string =>
      `Your phone is ${SENSED_WHERE[place]}.`,
    lastReported: "Last reported",
    startedAt: (at: string): string => `Started ${at}`,
    endUnconfirmed: "actual end unconfirmed",
    noEndYet: "no end reported yet",
    /** What ran into a fact of another kind (#3900). */
    ranInto: (fact: string, at: string): string => `${fact} since ${at}`,
    edit: "Edit",
    editWhat: (what: string): string => `Edit ${what}`,
    editStart: "Edit start",
    switchActivity: "Switch activity",
    guessNext: "Clock's guess next",
    notRecorded: "Not recorded",
    reviewGuess: "Review guess",
    /** The layer sheet. */
    change: (role: string): string => `Change ${role.toLowerCase()}`,
    changeOnly: "Change only this piece",
    keepsBefore: (first: boolean): string =>
      first
        ? "Clock makes a fresh guess for the new place."
        : "The pieces before it stay. Clock guesses the rest again.",
    elsewhere: (place: SensedPlace): string =>
      `Your phone is ${SENSED_WHERE[place]}, so this place is off for now.`,
    /** The start sheet. */
    whenStarted: "When did it start?",
    changeStart: "Change start",
    started: "Started",
    saveFrom: "Save start",
    saveCorrection: "Save correction",
    cancel: "Cancel",
    yesterday: (at: string): string => `${at} yesterday`,
    whichDay: "Which day",
    keepEnd: (what: string, at: string): string =>
      `Keep ${what}'s end at ${at}`,
    today: "Today",
    yesterdayDay: "Yesterday",
    preview: {
      save: (what: string, at: string): string => `Save ${what} from ${at}.`,
      ends: (what: string, at: string): string => `${what} ends · ${at}`,
      endsUnknown: (what: string): string =>
        `${what} ends at a time you didn't say`,
      starts: (what: string, at: string): string => `${what} starts · ${at}`,
      same: (from: string, to: string): string =>
        `Start ${from} → ${to}. Same entry.`,
      noNew: "No new entry.",
      early: (at: string): string => `Choose a start after ${at}.`,
      outside: "Choose a time since yesterday began, no later than now.",
      pastEnd: (at: string): string => `Choose a start before it ended, ${at}.`,
      already: "That's what you said you're doing.",
      unchanged: "Pick a new start: this is when it starts now.",
      gap: (from: string, to: string, what: string, at: string): string =>
        `${from}–${to} stays unsaid. ${what} starts · ${at}. No new entry.`,
      overlaps: (what: ReadonlyArray<string>): string =>
        `Overlaps ${what.join(", ")}. Nothing will change. Pick a different time or cancel.`,
    },
    /** Switch activity. */
    startOther: "Start something else",
    current: (what: string, place: string): string =>
      `Current: ${what} · ${place}`,
    placeIs: (place: string): string => `Place: ${place}`,
    changePlace: "Change place",
    keepPlace: "Keep this place",
    doingNext: "Doing next",
    saveSwitch: "Save switch",
    saved: (what: string, at: string): string =>
      `Saved: ${what} · started ${at}.`,
    updated: (what: string, at: string): string =>
      `Updated: ${what} · started ${at}.`,
    /** A routine's steps (C2186, C2187, C2205). */
    steps: (routine: string): string => `${routine}: steps`,
    stepState: {
      done: "done",
      live: "under way",
      ahead: "to do",
      ticked: "done, no time",
      skipped: "skipped",
    } as const,
    pointed: "often left undone",
    doingNow: "Doing it now",
    doneNoTime: "Done, no time",
    skipStep: "Skipped",
    marked: (step: string, mark: "done" | "skipped"): string =>
      `${step}: ${mark === "done" ? "done" : "skipped"}`,
    finished: (routine: string, skipped: number): string =>
      skipped === 0
        ? `${routine}: finished`
        : `${routine}: finished, ${String(skipped)} left undone`,
    say: "Say your day",
    timesheet: "Timesheet",
    learned: "Clock learned",
    back: "Now",
    // The Now face and its ring (#3845), read by the dial until its removal.
    at: (place: Place | null): string =>
      place === null ? "Where are you?" : AT_PLACE[place],
    face: "What's happening now",
    nothing: "Not said",
    nothingHint: "Tap the place at the top to say what you're doing",
    /** Clock's guess for now, with nothing said (C2206). */
    guessed: (since: string): string => `Clock's guess, from ${since}`,
    yesThat: "Yes, that",
    changeGuess: "Change",
    fromNow: (what: string): string => `${what}, from now`,
    /** What was said ran into a fact of another kind (#3900): is it still so? */
    still: (what: string): string => `Still ${what}?`,
    yes: "Yes",
    since: (at: string): string => `since ${at}`,
    until: (at: string): string => `until ${at}`,
    usually: (minutes: number): string => `usually about ${length(minutes)}`,
    target: (minutes: number): string => `target ${length(minutes)}`,
    tick: (step: string): string => `Tick ${step}: when was it?`,
    /** A step still to do that Clock points out (C2205). */
    tickPointed: (step: string): string =>
      `Tick ${step}: when was it? Often left undone`,
    ticked: (step: string): string => `${step}, done`,
    skippedStep: (step: string): string => `${step}, skipped`,
    nextLine: (what: string, at: string | null): string =>
      at === null ? `Next: ${what}, now` : `Next: ${what}, about ${at}`,
    logActivity: "Log activity",
  },
  notSaid: (minutes: number, spans: ReadonlyArray<string>, more: boolean) =>
    `${length(minutes)} not said · ${spans.join(", ")}${more ? "…" : ""}`,
  plan: {
    line: (
      today: boolean,
      done: number,
      skipped: number,
      planned: number
    ): string =>
      `Practice ${today ? "today" : "that day"}: ${String(done)} done${
        skipped > 0 ? `, ${String(skipped)} skipped` : ""
      } · ${String(planned)} planned`,
    version: (v: number, at: string): string =>
      `Plan version ${String(v)}, made ${at}`,
    none: "No plan was kept that day.",
    /** Today, before its plan is kept: the one Clock would make now. */
    unkept: "Today's plan as Clock would make it now",
    refused:
      "Clock couldn't keep today's plan on this phone, so it shows the plan it would make now.",
    ahead: (day: string): string =>
      `${day} is Clock's guess and plan. It is kept when the day comes.`,
    factsChanged:
      "What's fixed for later today changed: a shift, a day off, an appointment or an errand.",
    replan: "Re-plan the rest of today",
    replanned: (at: string): string => `Re-planned from ${at}.`,
    notReplanned:
      "Clock couldn't keep the new plan on this phone, so the plan stays as it was.",
  },
  free: "Free",
  /** Planned practice the owner skipped, and why if they said. */
  skipped: (practice: string, why: string): string =>
    why === "" ? `${practice} skipped` : `${practice} skipped · ${why}`,
  timeline: {
    openReport: "Start reported · end unconfirmed",
    label: "The day, hour by hour",
    nowMark: (at: string): string => `Now ${at}`,
  },
  heldUp: {
    title: (today: boolean): string =>
      today ? "How today's plan held up" : "How the plan held up",
    asPlanned: (minutes: number): string =>
      `${length(minutes)} went as Clock guessed`,
    different: (n: number): string =>
      `${counted(n, "stretch", "stretches")} went differently`,
    notSaid: (minutes: number): string => `${length(minutes)} not said`,
    practice: (done: number, planned: number): string =>
      `Practice: ${String(done)} of ${String(planned)} planned hours done`,
  },
  /** The dial (#3845): place, mode, task, then its window. */
  dial: {
    title: "What are you doing?",
    mode: modeName,
    above: pathAbove,
    places: "Where you are",
    hubIn: (mode: Mode): string => `Into ${modeName(mode)}`,
    hubUp: "Back up",
    ring: "Turn to choose",
    ribbon: "Everything you can pick",
    startAt: (at: string): string => `start ${at}`,
    endAt: (at: string): string => `end ${at}`,
    stillGoing: "still going",
    face: "Turn back to when it started",
    bubble: "Pins",
    pinStart: "Pin the start here",
    pinEnd: "Pin the end here",
    clear: "Clear",
    slide: "Slide to keep",
    keepTitle: "Keep this?",
    started: "Started",
    ended: "Ended",
    agree: "Keep it",
    invalid: "It has to start since yesterday and end after it starts, by now.",
    sensedHere: (place: SensedPlace): string =>
      `Your phone is ${SENSED_WHERE[place]}`,
    sensedThen: (place: SensedPlace, from: string, until: string): string =>
      `Your phone was ${SENSED_WHERE[place]} ${from}–${until}`,
    anyway: "Keep it anyway",
    cancel: "Not yet",
    meets: "It covers",
    take: "This one takes the overlap (the other stays on record)",
    after: "Start this one after it",
    appStays: (what: string, from: string, until: string): string =>
      `The app's own record of ${what} ${from}–${until} stays`,
    kept: (what: string, from: string, until: string | null): string =>
      until === null
        ? `Now: ${what}, since ${from}`
        : `Kept: ${what}, ${from}–${until}`,
    card: {
      dialled: "Kept on the dial",
      said: "Said before the dial",
      app: "The app's own record",
    },
  },
  /** The gap deck (#3845): what Clock asks about stretches not said, today and yesterday. */
  deck: {
    title: "Fill the gaps",
    chip: (yesterday: boolean, asks: Card["kind"]): string =>
      `${yesterday ? "Yesterday" : "Today"} · ${CHIP[asks]}`,
    unsaid: (from: string, until: string): string =>
      `Nothing said, ${from} to ${until}`,
    stuck: (what: string, from: string, minutes: number): string =>
      `${what} since ${from}, ${length(minutes)}. Really?`,
    guess: (what: string): string => `Clock's guess was ${what}.`,
    noGuess: "What were you doing?",
    ring: "Turn to it, then tap the middle to go in or choose.",
    endAt: (at: string): string => `It ended at ${at}?`,
    endHint: "Turn to when it really ended, then tap the middle.",
    /** A place sensed whose end went unheard (C2243). */
    unended: (place: SensedPlace, from: string, known: string): string =>
      `${SENSED_IN[place]} since ${from}. Your phone last saw it at ${known}. When did you leave?`,
    leftAt: (place: SensedPlace, at: string): string =>
      `You left ${SENSED_LEFT[place]} at ${at}?`,
    leftHint: "Turn to when you left, then tap the middle.",
    after: (at: string): string => `Then, from ${at}?`,
    up: (name: string): string => `‹ ${name}`,
    forgot: "Don't remember",
    forgotKept: (from: string, until: string): string =>
      `Kept as not remembered, ${from}–${until}. Clock won't ask again.`,
    done: "That's all of them. The next ones come at a random moment, later.",
    later: "Later",
    laterSaid: "Left for now. They come back in a later deck.",
    pagerLabel: "cards",
  },
  /** The kinds a correction offers, Don't remember among them (C1762). */
  answers: [
    "rest",
    "leisure",
    "practice",
    "work",
    "drive",
    "appointment",
    "sleep",
    "other",
    "unknown",
  ] as const satisfies ReadonlyArray<Kind>,
  /** A time a picker offers; one before the day's midnight, or after the next, says so. */
  time: (at: string, dayBefore: boolean, dayAfter = false): string =>
    dayBefore ? `${at} (day before)` : dayAfter ? `${at} (next day)` : at,
  /** The wing's tabs (CLK5). */
  tabs: { today: "Today", week: "Week", facts: "Facts", overTime: "Over time" },
  /** The Over time tab (CLK5): does planning help? */
  overTime: {
    title: "Over time",
    question: "Does planning help?",
    about:
      'Practice sessions a week: done in a planned hour, and done at another time. "Before" is the week before Clock planned anything.',
    before: "Before",
    week: (monday: string): string => `Week of ${monday}`,
    inPlan: "In a planned hour",
    other: "At another time",
    tally: (done: number, planned: number, before: boolean): string =>
      before
        ? `${counted(done, "session")}`
        : `${counted(done, "session")} · ${counted(planned, "hour")} planned`,
    skipped: (n: number): string => `${counted(n, "hour")} skipped`,
    none: "Nothing yet: weeks show here once Clock has kept a day's plan.",
    phone: "Where your phone time went",
    phoneAbout:
      "The last 7 days on the phones that read it: the minutes each app was open, never what you did in it. A phone reads it once you turn on Usage access in Settings › Permissions.",
    phoneNone:
      "Nothing yet: your phone time shows here once a phone with Usage access on has read some.",
    phoneTotal: (minutes: number): string => `${length(minutes)} in all`,
    appMinutes: length,
    guesses: "How close the guesses were",
    guessesAbout:
      "Shows once Clock has learned from what you've said, guess by guess.",
  },
  /** The Facts tab (CLK5): what Clock knows, and how it guesses. */
  facts: {
    title: "Facts",
    about: "What Clock knows, and how it guesses",
    shifts: "Work shifts",
    shiftsAbout:
      "Clock plans around the shifts you give here. Tap a day to give its shift or mark it off.",
    week: (offset: number): string =>
      offset === 0 ? "This week" : "Next week",
    shift: (from: string, until: string): string => `${from}–${until}`,
    off: "Off",
    drive: "Drive",
    driveAbout: (minutes: number): string =>
      `${length(minutes)} each way, before and after each shift.`,
    games: "Games",
    game: (label: string, when: string, kickoff: string): string =>
      `${label}, ${when}, kickoff ${kickoff}`,
    noGames: "None ahead.",
    events: "Appointments and errands",
    event: (kind: string, when: string, from: string, until: string): string =>
      `${kind} · ${when} ${from}–${until}`,
    noEvents: "None coming up.",
    unnamed: "(no name)",
    add: "Add an appointment or errand",
    remove: "Remove",
    removeOne: (what: string): string => `Remove ${what}`,
    removed: (what: string): string => `Removed ${what}`,
    undo: "Undo",
    restored: (what: string): string => `${what} is back`,
    guesses: "How Clock guesses",
    guessesAbout:
      "Nothing to fill in. Each guess and its rule, and how far off it has run lately, from what you've said over the last few weeks.",
    guess: guesses,
    /** How close one number ran lately (CLK11). */
    lately,
    /** Guesses Clock doesn't measure, and why, in a line; null for one it measures. */
    unlearned: {
      sleep: null,
      windDown: null,
      around:
        "Games and appointments come too seldom for Clock to tell how far off this runs.",
      shows: "A show's time is the broadcast's, so there's nothing to learn.",
    } satisfies Readonly<Record<PredictorId, string | null>>,
    /** A move Clock proposes, as the owner reads it before answering. */
    proposal: (p: TuneProposal, timeOf: (m: Minute) => string): string =>
      `${ranOff(p.param, p.bias)}, ${String(p.weeks)} weeks running. Guess ${guessedAs(p.param, p.to, timeOf)} instead of ${guessedAs(p.param, p.from, timeOf)}?`,
    accept: "Accept",
    notNow: "Not now",
    accepted: (p: TuneProposal, timeOf: (m: Minute) => string): string =>
      `Clock now guesses ${guessedAs(p.param, p.to, timeOf)}. Plans made from now on use it; the ones already made stay as they were.`,
    declined: (p: TuneProposal, timeOf: (m: Minute) => string): string =>
      `Clock keeps guessing ${guessedAs(p.param, p.from, timeOf)}. It won't ask again while this run of weeks lasts. If a week breaks the run and it runs off again, it will.`,
    /** Kinds of day a task runs differently on (C2203). */
    cases: "Days that run differently",
    casesAbout:
      "When a task runs clearly longer or shorter on one kind of day, Clock asks whether to make that day its own case. You name the number.",
    noCases: "No kind of day runs differently yet.",
    /** A case the owner made, as a line. */
    case: (c: Case): string =>
      `${modeName(c.task)} ${CONTEXT_NAMES[c.context]}: ${
        c.as === "target" ? "target" : "usually"
      } ${length(c.minutes)}`,
    /** A split Clock proposes, with the number the owner is naming. */
    split: (p: SplitProposal, minutes: number): string =>
      `${modeName(p.task)} runs about ${length(p.usual)} ${CONTEXT_NAMES[p.context]} (${String(p.seen)} of the last ${String(p.ofDays)}), and about ${length(p.otherwise)} on other days. Make that its own case, with ${p.as === "target" ? "a target" : "a usual length"} of ${length(minutes)}?`,
    less: "5 minutes less",
    more: "5 minutes more",
    makeCase: "Make it its own case",
    splitAccepted: (p: SplitProposal, minutes: number): string =>
      `${modeName(p.task)} ${CONTEXT_NAMES[p.context]}: ${
        p.as === "target" ? "a target of" : "usually"
      } ${length(minutes)}. Other days stay as they are.`,
    /** Steps often left undone (C2205). */
    reminders: "Steps often left undone",
    remindersAbout:
      "When a routine's step is often left undone, Clock asks whether to point it out on the dial each time the routine starts.",
    noReminders: "No step is often left undone.",
    /** A step pointed out, as a line. */
    reminder: (task: Mode): string =>
      `${modeName(task)}: pointed out on the dial`,
    remind: (p: RemindProposal): string =>
      `${modeName(p.task)} was left undone on ${String(p.missed)} of the last ${String(p.ofRuns)} times you started ${modeName(parentOrSelf(p.task)).toLowerCase()}. Point it out on the dial each time?`,
    pointOut: "Point it out",
    stop: "Stop",
    stopPointing: (task: Mode): string => `Stop pointing out ${modeName(task)}`,
    remindStopped: (task: Mode): string =>
      `Clock won't point out ${modeName(task)} any more.`,
    remindAccepted: (p: RemindProposal): string =>
      `Clock will point out ${modeName(p.task)} each time you start ${modeName(parentOrSelf(p.task)).toLowerCase()}.`,
    remindDeclined: (p: RemindProposal, weeks: number): string =>
      `The routine stays as it is. Clock won't ask about ${modeName(p.task)} again for ${String(weeks)} weeks.`,
    splitDeclined: (p: SplitProposal, weeks: number): string =>
      `${modeName(p.task)} stays the same every day. Clock won't ask about it ${CONTEXT_NAMES[p.context]} again for ${String(weeks)} weeks.`,
  },
  /** A day's shift, from Facts (CLK5, CLK12). */
  shiftSheet: {
    title: (day: string): string => `Shift on ${day}`,
    start: "Start",
    end: "End",
    save: "Save",
    off: "Day off",
    cancel: "Cancel",
    saved: (day: string): string => `Shift saved for ${day}`,
    offSaved: (day: string): string => `${day} marked as a day off`,
  },
  /** Adding an appointment or errand, from Facts (CLK5). */
  eventSheet: {
    title: "Add an appointment or errand",
    appointment: "Appointment",
    errand: "Errand",
    what: "What",
    whatPlaceholder: "Dentist, haircut, groceries…",
    day: "Day",
    from: "From",
    to: "To",
    effect,
    add: "Add",
    cancel: "Cancel",
    added: (when: string): string => `Added for ${when}`,
  },
  /** The Week tab (CLK5): seven days of hours. */
  week: {
    title: (offset: number): string =>
      offset === 0 ? "This week" : offset > 0 ? "Next week" : "Last week",
    range: (from: string, until: string): string => `${from} – ${until}`,
    hint: "Solid is what happened or is fixed, hatched is Clock's guess, coloured is practice done and outlined is practice planned. Tap a day to open it, or an hour to see what's there.",
    look: (look: Look): string => LOOK_WORDS[look],
    session: "A practice session started",
    tapHour: "Tap an hour to see what's there.",
    hour: (when: string, label: string, from: string): string =>
      from === "" ? `${when}: ${label}` : `${when}: ${label} (${lower(from)})`,
    pagerLabel: "weeks",
    key: "Key",
  },
  /** "What happened here?", from a tap on any block before now (CLK4). */
  correct: {
    gapTitle: "Review this gap",
    stayInGap: "Choose times inside this gap. Other entries stay as they are.",
    title: "What happened here?",
    showing: (label: string, tag: string): string =>
      tag === "" ? `Now showing: ${label}` : `Now showing: ${label} (${tag})`,
    from: "From",
    to: "To",
    note: "Note",
    notePlaceholder: "e.g. groceries, couch, left work early",
    shiftHint: "Keeping it as Work with new times corrects this day's shift.",
    skipInstead: (practice: string): string =>
      `${practice} was planned: I skipped it`,
    change,
    save: "Save",
    cancel: "Cancel",
    saved: (what: string, from: string, until: string): string =>
      `Saved: ${what} ${from}–${until}`,
    /** An edit of something still going (CLE1): it is still going, from its new start. */
    savedGoing: (what: string, from: string): string =>
      `Saved: ${what} since ${from}, still going`,
    shiftSaved: (from: string, until: string): string =>
      `Shift corrected: ${from}–${until}`,
  },
  /** Practice an app recorded: its own record, shown as it is. */
  recorded: {
    title: (practice: string, from: string, until: string): string =>
      `${practice}, ${from}–${until}`,
    about: (practice: string): string =>
      `Recorded by ${practice} itself. It's the app's own record, so it stays as it is.`,
    close: "Close",
  },
  skip: {
    title: (practice: string, at: string | null): string =>
      at === null ? `Skip ${practice}?` : `Skip ${practice} at ${at}?`,
    ask: "Why? It helps see when planning works and when it doesn't.",
    reasons: [
      "Too tired",
      "No time",
      "Didn't feel like it",
      "Something came up",
      "Did other practice",
    ],
    own: "Or in your words",
    ownPlaceholder: "optional",
    save: "Skip it",
    cancel: "Cancel",
    saved: (practice: string): string => `${practice} skipped`,
    ahead: (label: string): string =>
      `${label} hasn't happened yet. You can skip it now.`,
  },
  unskip: {
    about:
      "You skipped this planned practice. It counts as skipped, not as not done.",
    undo: "Undo the skip",
    close: "Close",
    done: "Skip undone",
  },
  /** Fill in: the day's gaps as unticked lines (CLK4). */
  fill: {
    open: "Fill in ›",
    title: "What happened in the gaps?",
    hint: "Nothing is saved unless you tick it. Each line shows Clock's guess: tick it if that's right, or change the times or what it was first.",
    tick: "Save this line",
    what: "What",
    skipped: (practice: string): string =>
      `Skipped ${practice} (say why in the note)`,
    practice: (practice: string): string => `Practice: ${practice}`,
    guessed: (label: string): string => `Clock guessed: ${label}`,
    planned: (practice: string): string => `${practice} was planned`,
    noGuess: "Clock had no guess here",
    notePlaceholder: (skip: boolean): string =>
      skip ? "why you skipped it, if you like" : "optional",
    save: "Save ticked lines",
    notNow: "Not now",
    saved: (n: number): string =>
      n === 0 ? "Nothing ticked, nothing saved" : `Saved ${counted(n, "line")}`,
    none: "Nothing before now is left unsaid.",
    /** Ticked lines that can't be kept as they stand: an end before the start, or a skip no longer over the planned hour. */
    unsaved: (saved: number, unsaved: number): string =>
      `${saved === 0 ? "" : `Saved ${counted(saved, "line")}. `}${counted(unsaved, "ticked line")} can't be saved as ${unsaved === 1 ? "it stands" : "they stand"}: check ${unsaved === 1 ? "its" : "their"} times.`,
  },
  /** A day said aloud (CLK9): Say your day, and Here's what I heard. */
  said: {
    title: "Say your day",
    hint: "Say what you slept, worked, drove or practised. Home hears it, and you choose what Clock keeps.",
    say: "Say it",
    full: "This phone keeps no more days said. Each one home has is kept there.",
    open: (at: string): string => `What you said at ${at}`,
    waiting: "Home is hearing it…",
    held: "Home has it and hasn't heard it yet.",
    going: "It hasn't reached home yet.",
    failed: "Home couldn't say what it heard just now.",
    unheard: "Home couldn't make out words in it.",
    askAgain: "Ask again",
    sheetTitle: "Here's what I heard",
    nothing: "Home heard nothing it could put on your day.",
    unread: "I didn't catch:",
    tick: "Keep this",
    kept: "Kept",
    from: "From",
    until: "Until",
    which: "Which practice",
    span: (what: string, from: string | null, until: string | null): string =>
      from === null
        ? `${what} until ${until ?? "?"}`
        : until === null
          ? `${what} from ${from}`
          : `${what} ${from}–${until}`,
    minutes: (what: string, minutes: number): string =>
      `${what}, ${counted(minutes, "minute")}`,
    shift: (from: string, until: string): string =>
      `Your shift ${from}–${until}`,
    now: (what: string, from: string): string => `${what} since ${from}`,
    needs: "Give what's missing to keep it.",
    order: "Its end comes before its start: check its times.",
    saved: (n: number): string =>
      n === 0 ? "Nothing ticked, nothing kept" : `Kept ${counted(n, "line")}`,
    unsaved: (saved: number, unsaved: number): string =>
      `${saved === 0 ? "" : `Kept ${counted(saved, "line")}. `}${counted(unsaved, "ticked line")} can't be kept as ${unsaved === 1 ? "it stands" : "they stand"}: give what's missing, or check the times.`,
  },
  /** Why something said wasn't kept; what was typed stays in its field. */
  notKept: (why: Refusal): string => REFUSED[why],
} as const
