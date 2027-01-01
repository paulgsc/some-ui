/**
 * What Jobs › Today says of what waits on me (`./concerns`, JC4), in the
 * person's terms: one name for each concern and each next step, and the day
 * an ask names said as what it is.
 */
import {
  addDays,
  assertNever,
  counted,
  formatDay,
  timeOfDay,
} from "@some-ui/core-utils"

import type { Ask, AskDay, Concern, NextStep, Work } from "./concerns"

const CONCERN: Readonly<Record<Concern, string>> = {
  interview: "Interviews",
  assessment: "Assessments",
  question: "Recruiter requests",
  offer: "Offers",
  clarify: "Needs clarification",
}

const STEP: Readonly<Record<NextStep, string>> = {
  "choose-time": "Choose a time",
  "new-time": "Choose a new time",
  "confirm-time": "Confirm the time",
  "set-up": "Agree on a time",
  "take-online": "Take it on their page",
  "send-back": "Send your work back",
  "see-task": "See what they sent",
  "send-something": "Send what they ask for",
  answer: "Answer them",
  "read-on-board": "Read it on the job board",
  decide: "Answer the offer",
  "which-job": "Find which job it’s about",
  "what-asked": "Find what they’re asking",
}

const WORK: Readonly<Record<Work, string>> = {
  started: "In progress",
  later: "Saved for later",
  awaiting: "Awaiting confirmation",
}

/** `day` beside `today`: "today", "tomorrow", or its date. */
function dayBeside(day: string, today: string): string {
  if (day === today) return "today"
  return day === addDays(today, 1) ? "tomorrow" : formatDay(day)
}

function daySaid({ is, day, minutes }: AskDay, today: string): string {
  const said = `${dayBeside(day, today)}${minutes === null ? "" : `, ${timeOfDay(minutes)}`}`
  const past = day < today
  switch (is) {
    case "answer-by": {
      return past ? `Answer was due ${said}` : `Answer by ${said}`
    }
    case "set": {
      return past ? `Was set for ${said}` : `Set for ${said}`
    }
    case "offered": {
      return past ? `Times offered to ${said}` : `Times until ${said}`
    }
    case "theirs": {
      return `Their date: ${said}`
    }
    default: {
      return assertNever(is)
    }
  }
}

const requests = (n: number): string => counted(n, "request")

export const CONCERN_WORDS = {
  heading: "New requests",
  /** Under it (C1960): these first, the picks one step behind. */
  first: "Answer these before picking new jobs.",
  concern: CONCERN,
  step: STEP,
  work: WORK,
  /** Over my own work, under what is new. */
  yourWork: "Your work",
  today: "Today",
  /** How many are open, beside a level's name. */
  open: (n: number): string => `${requests(n)} open`,
  /** The same of those I said I booked, with no day yet. */
  answered: (n: number): string => `${requests(n)} you answered`,
  byStep: "By next step",
  byJob: "Choose a job",
  /** The clock to a screen reader: that some carry a date, or how many need me soon. */
  clocked: (near: number): string =>
    near === 0 ? ", with a date, " : `, ${String(near)} by tomorrow, `,
  clock: "A clock marks a date they gave. In amber: how many by tomorrow.",
  /** Under a job: the day the ask names, or the day it came. */
  when: ({ day, on }: Ask, today: string): string =>
    day === null ? `Asked ${formatDay(on)}` : daySaid(day, today),
  /** An ask whose job isn't known, where its role would be. */
  noJob: "No job matched",
  /** A level whose asks were all answered while I was away from it. */
  empty:
    "Nothing here waits on you, as far as this phone has read your record.",
  /** The same, while something new waits elsewhere, said over the screen. */
  noneLeft: "Nothing new is left here.",
  /**
   * That this phone may lack requests, wherever it lists them or has none to
   * list: it hasn't read all home holds. Once it has, while I look, that it did.
   */
  notAll:
    "This phone hasn’t read all of your Jobs record from home yet, so a request may be missing here.",
  nowAll: "This phone has now read all of your Jobs record from home.",
  /** An email the mail check couldn't keep, of which nothing more is known here (C3221). */
  left: "An email to read yourself",
  leftWhy:
    "It asks something of you and couldn’t be kept here. It’s still in your inbox, in the Gmail your job mail goes to. Reply to it or archive it there, and a later mail check clears this.",
  /** Over Today when home says so while I look. */
  leftSince: "An email asks something of you.",
  leftAside: "Put aside",
  /** Said once it is: how long for (`./ask-left`). */
  leftGone: (days: number): string =>
    `Put aside. It’s back within ${counted(days, "day")} if the email is still there.`,
  /** Said over Today when something waits on me that wasn't when it opened (C1961). */
  fresh: (n: number): string => `${counted(n, "new request")} for you.`,
  /** At the foot of the picks, once I let that go: a tap lists them. */
  putOff: (n: number): string =>
    n === 1 ? "1 request waits on you" : `${String(n)} requests wait on you`,
  show: (n: number): string => (n === 1 ? "Show it" : "Show them"),
} as const
