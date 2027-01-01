/**
 * What an ask's four slides say (JC4, #4552), in the person's terms: each
 * fact its email gives, and by name each one it doesn't, so nothing not known
 * passes for known.
 */
import {
  formatDay,
  formatWeekday,
  listed,
  timeOfDay,
} from "@some-ui/core-utils"
import type {
  Applied,
  Appointment,
  Board,
  Request,
  When,
} from "@some-ui/job-desk"
import { ownEnd, ownTime } from "@some-ui/job-desk"

import { boardLabels } from "./words"

/** The slides, in their order. */
export const SLIDES = ["ask", "applied", "company", "action"] as const

export type Slide = (typeof SLIDES)[number]

/** "Wed, Dec 30" */
const formatLongDay = (day: string): string =>
  `${formatWeekday(day)}, ${formatDay(day)}`

/** `HH:MM`, 24 hours, as the phone shows a time. */
function clock(time: string): string {
  if (time === "24:00") return "midnight"
  const [hour = 0, minute = 0] = time.split(":").map(Number)
  return timeOfDay(hour * 60 + minute)
}

/** `America/New_York` as "New York time"; mine as "Pacific". */
function zoneSaid(zone: string): string {
  if (zone === "America/Los_Angeles") return "Pacific"
  if (zone === "UTC") return "UTC"
  // `Etc/GMT+5` is five hours behind UTC: its sign is the other way about.
  const fixed = /^Etc\/GMT([+-])(\d+)$/.exec(zone)
  if (fixed !== null) return `UTC${fixed[1] === "+" ? "−" : "+"}${fixed[2]}`
  return `${zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " ")} time`
}

/** When it is for me, where that isn't as the email says it: "Dec 29, 4:00 PM for you". */
function mineSaid(when: When): string {
  const { day, zone, until } = when
  const mine = ownTime(when)
  if (mine.minutes === null || zone === "America/Los_Angeles") return ""
  const end = ownEnd(when).minutes
  const said = [
    ...(mine.day === day ? [] : [formatDay(mine.day)]),
    until === null || end === null
      ? timeOfDay(mine.minutes)
      : `${timeOfDay(mine.minutes)} to ${timeOfDay(until === "24:00" ? end + 1 : end)}`,
  ]
  return ` (${said.join(", ")} for you)`
}

/** A day an email names, whole, as it says it, and when it is for me where that differs. */
export function whenSaid(when: When): string {
  const { day, time, until, zone } = when
  const parts = [formatLongDay(day)]
  if (time !== null) {
    parts.push(
      until === null ? clock(time) : `${clock(time)} to ${clock(until)}`
    )
  }
  return `${parts.join(", ")}${time === null ? "" : zone === null ? " (time zone not given)" : ` ${zoneSaid(zone)}`}${mineSaid(when)}`
}

/** "30 minutes", "2 hours", "1 hour 30 minutes". */
function lengthSaid(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60]
  return [
    ...(h === 0 ? [] : [`${String(h)} ${h === 1 ? "hour" : "hours"}`]),
    ...(m === 0 ? [] : [`${String(m)} ${m === 1 ? "minute" : "minutes"}`]),
  ].join(" ")
}

const MODE: Readonly<Record<NonNullable<Request["mode"]>, string>> = {
  video: "Video call",
  phone: "Phone call",
  "in-person": "In person",
}

/** When, how and where an appointment is, a line each, as far as is known. */
export const appointmentLines = ({
  at,
  mode,
  place,
}: Appointment): ReadonlyArray<string> => [
  ...(at === null ? [] : [whenSaid(at)]),
  ...(mode === null ? [] : [MODE[mode]]),
  ...(place === null ? [] : [place]),
]

const AI: Readonly<Record<NonNullable<Request["ai"]>, string>> = {
  allowed: "Allowed",
  disclose: "Allowed, if you say you used it",
  "not-allowed": "Not allowed",
}

/** One fact under its name: a line, or several. */
export type Fact = {
  readonly name: string
  readonly says: ReadonlyArray<string>
}

const fact = (name: string, ...says: ReadonlyArray<string>): Fact => ({
  name,
  says,
})

/** The facts that matter to a kind of step, so one its email leaves out is said. */
const MATTERS: Readonly<
  Record<
    Request["kind"],
    ReadonlyArray<"time" | "length" | "how" | "attempts" | "ai">
  >
> = {
  "phone-screen": ["time", "length", "how"],
  interview: ["time", "length", "how"],
  assessment: ["length", "attempts", "ai"],
  form: [],
  offer: [],
  reply: [],
}

/**
 * What the email gives, and the names of what matters here that it doesn't.
 *
 * JT7 (promise, Change-Kind: defect, #4641):
 * - Claim: no line of a request's page says otherwise than its email does:
 *   what it is said to leave out, it leaves out; a length it gives as a range
 *   isn't said as one length; and a reply is said to be written only when
 *   nothing in it is left to fill in, with what is left to attach
 *   (`BRIEF_WORDS.through`).
 * - Family: each fact, given whole, in part (a day with no time) or not, over
 *   each kind of step; and a reply with a blank or none, that says it has a
 *   file with it or not, or that has a code or a link in brackets.
 * - Tolerance: `minutes` holds a range's longer end alone, so a length is
 *   always said as the most it takes. A blank is words in [brackets], as
 *   MAIL.md has it written; one written another way isn't seen.
 * - Proof: `__tests__/ask-words.test.ts`, "JT7".
 */
export function factsOf(
  request: Request,
  /** The day they wrote, when it was read from my mail. */
  wrote: string | null = null
): {
  readonly facts: ReadonlyArray<Fact>
  readonly unsaid: string | null
} {
  const { kind, replyBy, happens, minutes, mode, place, attempts, ai } = request
  const matters = MATTERS[kind]
  const facts = [
    ...(replyBy === null ? [] : [fact("Answer by", whenSaid(replyBy))]),
    ...(happens === null
      ? []
      : happens.is === "set"
        ? [fact("Set for", whenSaid(happens.at))]
        : [fact("Times they offer", ...happens.times.map(whenSaid))]),
    ...(minutes === null
      ? []
      : [fact("How long", `Up to ${lengthSaid(minutes)}`)]),
    ...(mode === null && place === null
      ? []
      : [
          fact(
            "Where",
            ...(mode === null ? [] : [MODE[mode]]),
            ...(place === null ? [] : [place])
          ),
        ]),
    ...(attempts === null
      ? []
      : [
          fact(
            "Attempts",
            attempts === 1 ? "Only one" : `Up to ${String(attempts)}`
          ),
        ]),
    ...(ai === null ? [] : [fact("Help from AI", AI[ai])]),
    ...(request.attachments.length === 0
      ? []
      : [fact("Attached to the email", ...request.attachments)]),
    ...(wrote === null ? [] : [fact("They wrote", formatLongDay(wrote))]),
  ]
  const missing = [
    ...(replyBy === null
      ? ["a day to answer by"]
      : replyBy.time === null
        ? ["a time to answer by"]
        : []),
    // They may leave the times to me, which isn't saying nothing of them.
    ...(matters.includes("time") && happens === null
      ? ["times to choose from"]
      : []),
    ...(happens?.is === "set" && happens.at.time === null
      ? ["what time it starts"]
      : []),
    ...(happens?.is === "offered" && happens.times.some((t) => t.time === null)
      ? ["what time on each day they offer"]
      : []),
    ...(matters.includes("length") && minutes === null
      ? ["how long it takes"]
      : []),
    ...(matters.includes("how") && mode === null && place === null
      ? ["how you’d meet"]
      : []),
    ...(mode === "in-person" && place === null ? ["where"] : []),
    ...(matters.includes("attempts") && attempts === null
      ? ["how many attempts"]
      : []),
    ...(matters.includes("ai") && ai === null
      ? ["whether AI help is allowed"]
      : []),
  ]
  return {
    facts,
    unsaid:
      missing.length === 0
        ? null
        : `The email doesn’t say ${orListed(missing)}.`,
  }
}

/** "a", "a or b", "a, b or c". */
const orListed = (items: ReadonlyArray<string>): string =>
  listed(items).replace(/ and (?=[^,]*$)/, " or ")

/** The application as it was when I sent it: what was kept, and what wasn't. */
export function appliedFacts(applied: Omit<Applied, "card">): {
  readonly facts: ReadonlyArray<Fact>
  readonly unsaid: string | null
} {
  const { on, board, location, pay } = applied
  const missing = [
    ...(on === null ? ["the day"] : []),
    ...(board === null ? ["where you applied"] : []),
    ...(location === null ? ["the location"] : []),
    ...(pay === null ? ["the pay"] : []),
  ]
  return {
    facts: [
      ...(on === null ? [] : [fact("Applied", formatLongDay(on))]),
      ...(board === null ? [] : [fact("Through", boardLabels[board])]),
      ...(location === null ? [] : [fact("Location", location)]),
      ...(pay === null ? [] : [fact("Pay it named", pay)]),
    ],
    unsaid: missing.length === 0 ? null : `Not kept then: ${listed(missing)}.`,
  }
}

export const ASK_WORDS = {
  /** The four slides, for a screen reader, and each one's tab. */
  slides: "slides",
  tab: {
    ask: "Their ask",
    applied: "As applied",
    company: "Company",
    action: "Your answer",
  } satisfies Record<Slide, string>,
  title: {
    ask: "What they’re asking",
    applied: "The job when you applied",
    company: "The company, and you",
    action: "Your answer",
  } satisfies Record<Slide, string>,
  /** Over their own words, copied from the email. */
  theirWords: "In their words",
  /** An ask read from mail, with a deck from before the exact request was kept, or none. */
  noExact: (wrote: string): string =>
    `Their exact words aren’t kept here. They came in the email of ${formatDay(wrote)}.`,
  /** The same, where its deck has a way to answer: the email isn't it (C3114). */
  noExactOnly: "Their exact words aren’t kept here.",
  /** One I recorded by hand. */
  byHand: "You recorded this yourself, so what they wrote isn’t here.",
  attachmentsStay: "Attachments came with the email and aren’t kept here.",
  /** The other asks of the same job, each a way to it. */
  others: "They also asked",
  saved: "What the job asked for",
  noApplied: "No application of yours is matched to this one.",
  /** On what was looked up later, which I didn't know when I applied. */
  lookedUp: (on: string, applied: string | null): string =>
    `Looked up ${formatDay(on)}${applied !== null && applied < on ? ", after you applied" : ""}.`,
  noCompany: "Nothing has been looked up about them yet.",
  sources: "Where this comes from",
  suggestion: "A suggestion",
  /** A reply to write myself: who it goes to. */
  writeTo: (to: string): string => `Write to ${to}`,
  /** Under the way to do it, when nothing here opens it. */
  thenSay: "Answer them, then say here what you did.",
  /** The way to a message a board keeps behind its login, by the board's name (C3170). */
  openOnBoard: (board: Board): string => `Open it on ${boardLabels[board]}`,
  onBoard: (board: Board): string =>
    `It opens your messages on ${boardLabels[board]}. Read theirs, then come back and say here what you did.`,
  /** A booked step whose request this phone doesn’t have, so nothing names its job. */
  unlisted: "A job no longer listed here",
  /** Of an ask that takes an earlier one's place: the time that had, when known. */
  insteadOf: (at: When | null): string =>
    at === null
      ? "This takes the place of what they asked before."
      : `This takes the place of the one set for ${whenSaid(at)}. That time is off.`,
  /** After I opened it: opened, never done. */
  opened: (on: string): string =>
    `You opened it ${formatDay(on)}. Say below what you did.`,
  /**
   * Under the way to do it, when they gave neither a page nor an address
   * (C3114): which email it is, by what is kept of it. It may be gone from the inbox
   * already (C3168), so it says where it came; only while the request is open
   * does it say how to find it.
   */
  inEmail: (company: string, wrote: string): string =>
    `What they wrote came in ${company}’s email of ${formatDay(wrote)}, to the Gmail your job mail goes to.`,
  /** By their words, where some are kept to copy, else by their name. */
  findIt: (company: string | null): string =>
    `While it’s in the inbox, searching there for ${company ?? "their words"} finds it.`,
} as const
