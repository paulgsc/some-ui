/**
 * The next step's deck words (JOBMAIL-STEP), in the person's terms: what the
 * step is and what going through means, one template per kind of step, what
 * each card is, and what I can say I did. One table, so no machinery reaches
 * the screen (CLAUDE.md, "State in the person's terms").
 */
import { formatDay } from "@some-ui/core-utils"
import type {
  BriefCardKind,
  NextStepKind,
  NextStepReason,
  StepAct,
} from "@some-ui/job-desk"

/**
 * A kind of step: its name, what they ask, and how a card that waits says
 * it, one kind and never two (the owner, 2026-12-10: "we can't have
 * Schrodinger's cat here").
 */
type StepWords = {
  readonly name: string
  readonly asks: string
  /** After the company's name, on a reply that waits: "Acme asked for a phone screen". */
  readonly asked: string
}

/** The template for each kind of next step: the deck's first card. */
const STEP: Readonly<Record<NextStepKind, StepWords>> = {
  "phone-screen": {
    name: "A phone screen",
    asks: "They’d like a first call with you.",
    asked: "asked for a phone screen",
  },
  assessment: {
    name: "An assessment",
    asks: "They’d like you to take a test or a take-home.",
    asked: "asked you to take an assessment",
  },
  interview: {
    name: "An interview",
    asks: "They’d like to set up an interview.",
    asked: "asked for an interview",
  },
  form: {
    name: "Something to send",
    asks: "They’re asking for a form, answers, documents or your availability.",
    asked: "asked you to send something",
  },
  offer: {
    name: "An offer",
    asks: "They’ve offered you the job.",
    asked: "made you an offer",
  },
  reply: {
    name: "A reply",
    asks: "Someone wrote back and is waiting on your answer.",
    asked: "wrote back and waits on your answer",
  },
}

export const BRIEF_WORDS = {
  /** On a job or reply, the way into its deck. */
  read: "Read the brief",
  /** On an ask no brief has come for, the way to say what I did or let it pass. */
  answer: "Answer it",
  /** The same as `read`, for a step I'm going through with, beside others of its job, by the day they asked. */
  readOf: (kind: NextStepKind, on: string): string =>
    `${STEP[kind].name}, asked ${formatDay(on)}: read the brief`,
  /** The deck's name, for a screen reader. */
  cards: "cards",
  back: "Back to Jobs",
  title: (company: string, role: string | null): string =>
    role === null ? company : `${role} at ${company}`,
  card: {
    step: "What they’re asking",
    job: "The job",
    company: "The company",
    highlights: "Highlights",
    lowlights: "Lowlights",
    "fit-for": "Why you fit",
    "fit-against": "Why you might not",
    suggestion: "Go through, or not",
  } satisfies Record<BriefCardKind, string>,
  step: STEP,
  /** The step's facts, on its card. */
  /** Their day: when it's due, or when it's set for, which the reply may not tell apart. */
  by: (day: string): string => `Their date: ${formatDay(day)}`,
  minutes: (n: number): string => `About ${String(n)} minutes`,
  /** "Do it": how the step is done from here, by how the reply asks it (JOBMAIL-ACT). */
  doIt: {
    link: "Do it on their page",
    reply: "Open your reply",
  } satisfies Record<StepAct["via"], string>,
  /** Under "Do it", what happens and what's left to me. */
  through: {
    link: "It opens their page. Then say here what you did.",
    reply:
      "It opens your mail app with the reply written and addressed. Check it, send it, then say here what you did.",
  } satisfies Record<StepAct["via"], string>,
  noAct:
    "Nothing to open from here: answer them by email, then say here what you did.",
  /** The deck's own suggestion, on its last card. */
  suggests: {
    go: "It suggests going through.",
    "no-go": "It suggests letting this one pass.",
  },
  /** Where the points came from, under each card. */
  from: "From",
  yourWork: "your résumé",
  /** What I did, each kept with one tap. */
  scheduled: "I’ve scheduled it",
  done: "I’ve done it",
  noGo: "Not this one",
  /** After Scheduled: on what day, which may be left unset. */
  whenAsk: "On what day?",
  day: "Day",
  keepDay: "Keep",
  noDay: "No set day",
  /** After No-go, why; any one records it. */
  whyAsk: "Why not?",
  reason: {
    interview: "I don’t expect to do well in the interview",
    assessment: "I don’t expect to do well in the test",
    role: "The role",
    company: "The company",
    pay: "The pay",
    timing: "The timing",
    other: "Something else",
  } satisfies Record<NextStepReason, string>,
  /** An optional line of my own, sent with the tap. */
  ownWords: "In your own words (optional)",
  /** Under it: true of what I say from this version on (C3087). */
  ownWordsStay:
    "Kept in your record. The morning run learns what you answered, never your words here or why you let one pass.",
  /** What I said, kept: shown on the first and last cards once I answered. */
  said: {
    scheduled: (on: string | undefined): string =>
      on === undefined
        ? "You scheduled it."
        : `You scheduled it for ${formatDay(on)}.`,
    /** A go kept from before it was retired: going through, no day. */
    go: "You said you’d go through.",
    done: "You said it’s done.",
    "no-go": (reason: NextStepReason, mailed: boolean): string =>
      `You let this one pass: ${REASON_LOWER[reason]}.${mailed ? " Its email goes to the trash on the next mail pass." : ""}`,
    /** What my mail showed, when I hadn't said (JOBMAIL-ACT). */
    mailScheduled: (on: string | null): string =>
      on === null
        ? "Your mail shows it’s booked."
        : `Your mail shows it’s booked for ${formatDay(on)}.`,
    mailDone: "Your mail shows it’s done.",
    cancelled: "Your mail shows they called it off.",
    lapsed: "Its day passed, and nothing in your mail shows it was done.",
  },
  /** Answering again is kept too, and the newest answer stands. */
  changeMind: "Change your answer",
  /** Said over the screen once an answer is kept. */
  kept: "Kept. It’s in your record.",
  notKept: "That wasn’t kept on this phone. Try again.",
  noBrief: "No brief for this one.",
  /** Today's list of steps I scheduled and haven't done. */
  comingUp: "Coming up",
  /** A step on Coming up: its kind when a brief says, and its day. */
  booked: (kind: NextStepKind | null, on: string | null): string =>
    `${kind === null ? "A next step" : STEP[kind].name}${on === null ? ", no set day" : ` on ${formatDay(on)}`}`,
  /** On a booked step, when its job asked something since: it may have moved. */
  newer: "A newer message came after you booked this.",
  seeNewer: "See it",
  /** Takes a step off Coming up (kept as done). */
  doneBooked: "It’s done",
} as const

const REASON_LOWER: Readonly<Record<NextStepReason, string>> = {
  interview: "you don’t expect to do well in the interview",
  assessment: "you don’t expect to do well in the test",
  role: "the role",
  company: "the company",
  pay: "the pay",
  timing: "the timing",
  other: "something else",
}
