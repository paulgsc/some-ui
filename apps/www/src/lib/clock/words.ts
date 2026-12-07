/**
 * What Clock says (#3706, CLK3): every word its screens show, in one pure
 * table (CLAUDE.md, "State in the person's terms"). Where a block came from
 * is said as the owner knows it ("You said", "From your timesheet"), never
 * as the model's names for it.
 */
import { counted } from "@some-ui/core-utils"

import type { Kind, PracticeId } from "@/lib/clock/types"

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
  | "guess"
  | "planned"
  | "not-said"

const SOURCES: Readonly<Record<Source, string>> = {
  said: "You said",
  recorded: "Recorded by the app",
  timesheet: "From your timesheet",
  corrected: "As you corrected it",
  shift: "From your shift",
  schedule: "From the NFL schedule",
  event: "From what you added",
  guess: "Clock's guess",
  planned: "Planned practice",
  "not-said": "Not said",
}

/** How long, as the owner reads it: "4 h", "45 min", "1 h 30 min". */
function length(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${String(m)} min`
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`
}

export const CLOCK_WORDS = {
  /** The wing's name and what you come in for. */
  wing: {
    name: "Clock",
    job: "Your day as Clock guessed it, the practice it planned, and what happened",
  },
  kind: (kind: Kind): string => KINDS[kind],
  practice: (practice: PracticeId): string => PRACTICES[practice],
  /** The kinds the Now sheet offers, in its order. */
  kinds: [
    "rest",
    "leisure",
    "practice",
    "work",
    "drive",
    "appointment",
    "sleep",
    "other",
  ] as const satisfies ReadonlyArray<Kind>,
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
  now: {
    label: "Now",
    nothing: "Not said",
    since: (what: string, at: string): string => `${what}, since ${at}`,
    recording: (practice: string): string => `${practice}, recording`,
    fact: (what: string, from: string): string => `${what} · ${from}`,
    hint: "Tap to say what you're doing, and since when",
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
  timeline: {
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
  sheet: {
    title: "What are you doing now?",
    since: "Since",
    ago: [
      { label: "just now", minutes: 0 },
      { label: "15 min ago", minutes: 15 },
      { label: "30 min ago", minutes: 30 },
      { label: "1 h ago", minutes: 60 },
      { label: "2 h ago", minutes: 120 },
    ],
    which: "Which practice",
    note: "Note",
    notePlaceholder: "couch, laundry, a walk…",
    left: (n: number): string => `${counted(n, "character")} left`,
    save: "Save",
    cancel: "Cancel",
    pickFirst: "Pick what you're doing first.",
    saved: (what: string, at: string): string => `Now: ${what}, since ${at}`,
  },
  /** Why something said wasn't kept; what was typed stays in its field. */
  notKept: {
    full: "This phone keeps no more of what you tell Clock. What you typed is still here.",
    unwritable:
      "This phone couldn't save it just now. What you typed is still here: try Save again.",
    tooLong: "That note is longer than Clock keeps. Shorten it and save again.",
    malformed:
      "Clock couldn't keep that as it is. What you typed is still here.",
    taken:
      "Clock couldn't keep it just now. What you typed is still here: try Save again.",
  },
} as const
