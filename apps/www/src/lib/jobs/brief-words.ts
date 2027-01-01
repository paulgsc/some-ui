/**
 * The next step's deck words (JOBMAIL-STEP), in the person's terms: what the
 * step is and what going through means, one template per kind of step, what
 * each card is, and what I can say I did. One table, so no machinery reaches
 * the screen (CLAUDE.md, "State in the person's terms").
 */
import { assertNever, counted, formatDay } from "@some-ui/core-utils"
import type {
  BriefCardKind,
  NextStepKind,
  NextStepReason,
  StepAct,
} from "@some-ui/job-desk"

import type { EarlierAsk } from "./briefs"
import type { Answered } from "./course"

/**
 * A kind of step: its name and what they ask,
 * one kind and never two (the owner, 2026-12-10: "we can't have
 * Schrodinger's cat here").
 */
type StepWords = {
  readonly name: string
  readonly asks: string
}

/** The template for each kind of next step: the deck's first card. */
const STEP: Readonly<Record<NextStepKind, StepWords>> = {
  "phone-screen": {
    name: "A phone screen",
    asks: "They’d like a first call with you.",
  },
  assessment: {
    name: "An assessment",
    asks: "They’d like you to take a test or a take-home.",
  },
  interview: {
    name: "An interview",
    asks: "They’d like to set up an interview.",
  },
  form: {
    name: "Something to send",
    asks: "They’re asking for a form, answers, documents or your availability.",
  },
  offer: {
    name: "An offer",
    asks: "They’ve offered you the job.",
  },
  reply: {
    name: "A reply",
    asks: "Someone wrote back and is waiting on your answer.",
  },
}

/** What they ask of a call or interview they asked for before, in place of `asks` (#4640). */
const ANEW: Readonly<
  Partial<
    Record<NextStepKind, { readonly moved: string; readonly again: string }>
  >
> = {
  "phone-screen": {
    moved: "They’ve changed the time of your call.",
    again: "They’ve written again about your call.",
  },
  interview: {
    moved: "They’ve changed the time of your interview.",
    again: "They’ve written again about your interview.",
  },
}

/** What an ask is before a deck says: a screen may be a call or a test. */
const ASKED: Readonly<Record<EarlierAsk["event"], string>> = {
  reply: "A reply",
  screen: "A screen or a test",
  interview: "An interview",
  offer: "An offer",
}

/** What an ask was, and the day it came. */
export const askedSays = ({
  kind,
  event,
  on,
}: Pick<EarlierAsk, "kind" | "event" | "on">): string =>
  `${kind === null ? ASKED[event] : STEP[kind].name}, asked ${formatDay(on)}.`

/** How an ask ended with nothing said of how it went. */
export const unsaidSays = (
  unsaid: NonNullable<EarlierAsk["unsaid"]>
): string => {
  const { said } = BRIEF_WORDS
  return {
    passed: said.passed,
    lapsed: said.lapsed,
    done: said.mailDone,
    "called-off": said.cancelled,
  }[unsaid]
}

/** My answer, in a row: what follows from it, its own page says. */
export function answerSays(answer: Answered): string {
  switch (answer.answer) {
    case "done": {
      return BRIEF_WORDS.said.done
    }
    case "go": {
      return BRIEF_WORDS.said.go
    }
    case "scheduled": {
      return BRIEF_WORDS.said.scheduled(answer.on)
    }
    case "no-go": {
      return `Closed by you: ${REASON_LOWER[answer.reason]}.`
    }
    default: {
      return assertNever(answer)
    }
  }
}

/**
 * A blank left in a reply for me ("[choose one]", MAIL.md step 8): words in
 * brackets. A code ("[REQ-12]") or a link's text is none.
 */
const BLANK = /\[[^\]\n]+ [^\]\n]+\](?!\()/

export const BRIEF_WORDS = {
  /** A company no email or posting gave a name for. */
  noName: "A company not named",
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
  /** What they ask: anew, where it takes the place of an earlier ask of its kind. */
  asks: (
    kind: NextStepKind,
    instead: { readonly how: "moved" | "again" | "other" } | null
  ): string =>
    (instead === null || instead.how === "other"
      ? undefined
      : ANEW[kind]?.[instead.how]) ?? STEP[kind].asks,
  /** The step's facts, on its card. */
  /** Their day: when it's due, or when it's set for, which the reply may not tell apart. */
  by: (day: string): string => `Their date: ${formatDay(day)}`,
  minutes: (n: number): string => `About ${String(n)} minutes`,
  /** "Do it": how the step is done from here, by how the reply asks it (JOBMAIL-ACT). */
  doIt: {
    link: "Do it on their page",
    reply: "Open your reply",
  } satisfies Record<StepAct["via"], string>,
  /** Under "Do it", what happens and what's left to me, in a reply its blanks and its file. */
  through: (act: StepAct): string => {
    if (act.via === "link")
      return "It opens their page. Then say here what you did."
    const hasBlank = BLANK.test(act.body)
    const file = /\battach/i.test(act.body) ? "attach the file, " : ""
    return `It opens your mail app with ${hasBlank ? "a reply started" : "the reply written"} and addressed. ${hasBlank ? "Fill in each [bracket]" : "Check it"}, ${file}send it, then say here what you did.`
  },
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
  /** The same, of a message on a job board, whether or not it asked for anything (C3170). */
  dealtThere: "I’ve dealt with it there",
  /** In its place, and first, once there is a draft to send there (#4715). */
  sentIt: "I’ve sent it",
  /** In its place while the day it is set for is to come (JT9). */
  inDiary: "It’s in my diary",
  noGo: "Not interested",
  /** After Not interested, when its job asks more than one thing: this one unless I say all. */
  closeWhich: "What to close",
  closeOne: "This request",
  /** With how many of its requests are open, where that is more than this one. */
  closeJob: (n: number): string =>
    n < 2 ? "The whole job" : `The whole job, ${counted(n, "open request")}`,
  /** Puts it aside, still waiting on me. */
  later: "Later",
  savedForLater: "Saved for later",
  /** Put aside too late: nothing asks for it since. */
  waitsNoMore: "This one no longer waits on you.",
  keptForLater: "Saved for later. It’s on Today, under your work.",
  /** Said once their page or my reply is opened: it isn't gone from Today. */
  begun: "It’s under In progress on Today now, till you answer it.",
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
  sayWhy: "Or say why, up to a minute, then pick a reason",
  /** Under what I say of a no (C3095). It can't be deleted yet, so it says no such thing. */
  sayWhyStays:
    "What you say goes home once you answer, and stays there. No run reads it, and nothing sends it on.",
  /** What I said, kept: shown on the first and last cards once I answered. */
  said: {
    scheduled: (on: string | undefined): string =>
      on === undefined
        ? "You scheduled it."
        : `You scheduled it for ${formatDay(on)}.`,
    /** A go kept from before it was retired: going through, no day. */
    go: "You said you’d go through.",
    done: "You said it’s done.",
    /** One I gave before the day it is set for (JT9). */
    doneEarly: (on: string): string =>
      `You said it’s done. It’s set for ${formatDay(on)}.`,
    "no-go": (reason: NextStepReason): string =>
      `Closed by you: ${REASON_LOWER[reason]}. This app sent no reply.`,
    /** What my mail showed, when I hadn't said (JOBMAIL-ACT). */
    mailScheduled: (on: string | null): string =>
      on === null
        ? "Your mail said it’s booked."
        : `Your mail said it’s booked for ${formatDay(on)}.`,
    mailDone: "Your mail said it’s done.",
    cancelled: "Your mail said they called it off.",
    lapsed: "Its day passed, and nothing in your mail showed it was done.",
    /** The same by its days alone, before my mail says (#4769). */
    passed: "Its day passed, and nothing says how it went.",
  },
  /** Over the requests I answered, in Record (#4642). */
  earlier: "Earlier requests",
  /** One of them: what it asked and when, then what I said of it, or that its day went by. */
  earlierSays: (
    ask: Pick<EarlierAsk, "kind" | "event" | "on" | "answer" | "unsaid">
  ): string =>
    [
      askedSays(ask),
      ...(ask.answer === null ? [] : [answerSays(ask.answer)]),
      ...(ask.unsaid === null ? [] : [unsaidSays(ask.unsaid)]),
    ].join(" "),
  /** The way back to it. */
  openAnswered: "Open it",
  /** The older ones, which the list leaves out until asked. */
  moreAnswered: "Show older ones",
  /** Answering again is kept too, and the newest answer stands. */
  changeMind: "Change your answer",
  /**
   * Beside it, on any request from my mail that is answered, settled or
   * replaced: one line for every one, true before its email goes and after (C3169).
   */
  emailGoes:
    "An email leaves your inbox once nothing in it is needed. Nothing you say here brings it back.",
  /** Said over the screen once an answer is kept. */
  kept: "Kept. It’s in your record.",
  /** This one closed, and not every other of its job. */
  keptPartly:
    "This request is closed. Not every other one was: they’re still on Today.",
  notKept: "That wasn’t kept on this phone. Try again.",
  /** On an address no ask of mine has. */
  noAsk: "Nothing here waits on you.",
  /** Today's list of steps I scheduled and haven't done. */
  comingUp: "Coming up",
  /** The calls and interviews among them, over Interview's practice. */
  appointments: "Your appointments",
  /** A row my mail says is off, in place of its day. */
  calledOff: "They called it off.",
  /** Beside my own answer, which stands: what my mail says otherwise. */
  besideOff: "Your mail said they called it off.",
  besideDone: "Your mail said it’s done.",
  besideMoved: (to: string): string => `Your mail had it for ${to}.`,
  joinCall: "Join the call",
  /** A step on Coming up: its kind when a brief says, and its day. */
  booked: (kind: NextStepKind | null, on: string | null): string =>
    `${kind === null ? "A next step" : STEP[kind].name}${on === null ? ", no set day" : ` on ${formatDay(on)}`}`,
  /** On an earlier request's own screen, over the way to the later one. */
  replaced: "A later email took the place of this one.",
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
