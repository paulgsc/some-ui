import { z } from "zod"

import { AppliedPartSchema, BOARDS, lineOf } from "./application"
import { EventIdSchema, HttpsUrlSchema, MAX_URL } from "./shared"

/**
 * The two cards `some-ui.job-brief/4` adds to `/3`'s (`./brief`, #4550):
 * what one email asks, as it says it, and what was saved when I applied.
 *
 * Every fact is the email's or the record's own. One it doesn't give is
 * `null`, which the phone says as not known: never a guess, and never what
 * another request of the same kind said.
 */

/** Policy (C3081): the longest excerpt of the email a request keeps. */
export const MAX_EXCERPT = 300
/** The longest a /2 or /3 step may say it takes, in minutes: a working day. */
export const MAX_STEP_MINUTES = 480
/** The longest a request may say it takes: a hundred hours. */
const MAX_WORK_MINUTES = 6_000
const MAX_ATTACHMENTS = 10
const MAX_ATTACHMENT_NAME = 200
const MAX_OFFERED = 12
const MAX_ATTEMPTS = 100
const MAX_FACT = 200
const MAX_SAVED = 3
const MAX_SAVED_TEXT = 240

/**
 * What a reply asks me to do next. Each has a template of words on the
 * phone (what they ask, and what going through means), so the deck says it
 * the same way every time.
 *
 * - `phone-screen`: book or take a first call.
 * - `assessment`: an online test or a take-home to complete.
 * - `interview`: book an interview, past a first call.
 * - `form`: send something: a form, answers, documents or my availability.
 * - `offer`: answer an offer.
 * - `reply`: write back to a person, about none of the above.
 */
export const NEXT_STEP_KINDS = [
  "phone-screen",
  "assessment",
  "interview",
  "form",
  "offer",
  "reply",
] as const

export type NextStepKind = (typeof NEXT_STEP_KINDS)[number]

/** The longest subject a ready reply carries. */
export const MAX_REPLY_SUBJECT = 200
/** The longest body a ready reply carries, so its mail link opens on any phone. */
export const MAX_REPLY_BODY = 1_500

export const ReplySubjectSchema = lineOf(MAX_REPLY_SUBJECT)
export const ReplyBodySchema = z
  .string()
  .min(1)
  .max(MAX_REPLY_BODY)
  // oxlint-disable-next-line no-control-regex -- tabs and line breaks (LF or CRLF) only, as a mail body holds them
  .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]+$/u)

/** 24-hour `HH:MM`, on the zone's own clock. */
const TimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)

/**
 * A day the email names, with its time and zone when it gives them, and when
 * a window ends (`until`: "between 1 and 4 PM"). Each is as the email says
 * it, never moved to another zone. A zone is an IANA name
 * (`America/Los_Angeles` for "Pacific"), and only beside a time.
 */
export const WhenSchema = z.union([
  z.strictObject({
    day: z.iso.date(),
    time: z.null(),
    until: z.null(),
    zone: z.null(),
  }),
  z.strictObject({
    day: z.iso.date(),
    time: TimeSchema,
    until: TimeSchema.nullable(),
    zone: z
      .string()
      .max(64)
      .regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)
      .nullable(),
  }),
])

export type When = z.infer<typeof WhenSchema>

/**
 * When what they ask for happens, apart from the day they want an answer by:
 * `set` on one time, or `offered` as times to pick from. Neither is a
 * booking: only their confirmation is (`some-ui.job-booking/1`).
 */
const HappensSchema = z.discriminatedUnion("is", [
  z.strictObject({ is: z.literal("set"), at: WhenSchema }),
  z.strictObject({
    is: z.literal("offered"),
    times: z.array(WhenSchema).min(1).max(MAX_OFFERED),
  }),
])

export type Happens = z.infer<typeof HappensSchema>

/** How they meet me. */
export const MEETING_MODES = ["video", "phone", "in-person"] as const

/**
 * What the email says of AI help on the work it asks for: allowed, allowed
 * when I say I used it, or not allowed.
 */
export const AI_RULES = ["allowed", "disclose", "not-allowed"] as const

/** Where to go, as the email says it. */
export const PlaceSchema = lineOf(MAX_FACT)

/** Card 1 of /4: the exact request. */
export const RequestSchema = z.strictObject({
  card: z.literal("step"),
  kind: z.enum(NEXT_STEP_KINDS),
  /**
   * The email's own words that ask it, unbroken and unchanged but for line
   * breaks read as spaces; null when the message carries none of the
   * employer's words (a board's notice).
   */
  excerpt: lineOf(MAX_EXCERPT).nullable(),
  replyBy: WhenSchema.nullable(),
  happens: HappensSchema.nullable(),
  /** How long they say it takes; of a range, its longer end. */
  minutes: z.int().min(1).max(MAX_WORK_MINUTES).nullable(),
  mode: z.enum(MEETING_MODES).nullable(),
  /** Where they meet in person, as the email says it. */
  place: PlaceSchema.nullable(),
  /** How many times it may be submitted. */
  attempts: z.int().min(1).max(MAX_ATTEMPTS).nullable(),
  ai: z.enum(AI_RULES).nullable(),
  /** The attachments' names; the files stay in Gmail. */
  attachments: z.array(lineOf(MAX_ATTACHMENT_NAME)).max(MAX_ATTACHMENTS),
  /** The employer's page where it is done, or a board's own messages page. */
  page: HttpsUrlSchema.max(MAX_URL).nullable(),
  /** Who a reply goes to, and one ready to send when a reply is how it is done. */
  reply: z
    .strictObject({
      to: z.email().max(254),
      ready: z
        .strictObject({ subject: ReplySubjectSchema, body: ReplyBodySchema })
        .nullable(),
    })
    .nullable(),
  /** The link that opens this message in Gmail, straight to it or as a search that finds it. */
  message: HttpsUrlSchema.max(MAX_URL)
    .regex(/^https:\/\/mail\.google\.com\/mail\//)
    .nullable(),
  /** The earlier ask this one takes the place of (an interview moved), by its reply's id. */
  replaces: EventIdSchema.nullable(),
})

/**
 * Card 2 of /4: the application as it was saved when I sent it, from the
 * pick or the confirmation in the record. Nothing looked up later is here:
 * that is the deck's other cards, as of its `written`.
 */
export const AppliedSchema = z.strictObject({
  card: z.literal("applied"),
  /** The day it was sent. */
  on: z.iso.date().nullable(),
  board: z.enum(BOARDS).nullable(),
  location: AppliedPartSchema.nullable(),
  /** The pay as the posting said it. */
  pay: lineOf(MAX_FACT).nullable(),
  /** What the posting asked for, as saved. */
  saved: z.array(lineOf(MAX_SAVED_TEXT)).max(MAX_SAVED),
})

/** A message's text with each line break, and the space around it, read as one space. */
const unbroken = (text: string): string =>
  text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ")

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/**
 * What is wrong with an excerpt against the text of the message it was taken
 * from: it must be in it word for word, whole words at both ends, but for
 * line breaks (`unbroken`). That it doesn't leave out what changes its sense
 * ("do not") is the pass's to see.
 */
export function excerptFindings(
  excerpt: string | null,
  text: string
): ReadonlyArray<string> {
  if (excerpt === null) return []
  const said = unbroken(text)
  const cuts = (a: string | undefined, b: string | undefined): boolean =>
    [a, b].every((c) => c !== undefined && LETTER_OR_DIGIT.test(c))
  for (
    let at = said.indexOf(excerpt);
    at !== -1;
    at = said.indexOf(excerpt, at + 1)
  ) {
    const end = at + excerpt.length
    if (!cuts(said[at - 1], excerpt[0]) && !cuts(excerpt.at(-1), said[end]))
      return []
  }
  return ["The excerpt isn't in the message: copy its own words, unbroken."]
}

/** What the mailbox refuses anywhere in a file (its `carriesRefusal`): a Drive link, or bytes in text. */
const REFUSED =
  /drive\.google\.com|docs\.google\.com\/(?:uc|open|file)|\bdata:[\w.+-]+\/[\w.+-]+[;,]|[A-Za-z0-9+/=_-]{256,}/i

/**
 * What is wrong with the email's own words or links for the mailbox, which
 * would refuse the whole file for one of them (MB2).
 */
export function mailboxFindings(
  fields: Readonly<Record<string, string | null>>
): ReadonlyArray<string> {
  return Object.entries(fields).flatMap(([name, value]) =>
    value !== null && REFUSED.test(value)
      ? [
          `The mailbox takes no file whose ${name} has a Drive link or so long a code: leave it out, since the message's link leads there.`,
        ]
      : []
  )
}

/**
 * What is wrong with a time read from mail, beyond its schema: a zone no
 * calendar knows, or a window that ends before it starts.
 */
export function whenFindings({
  time,
  until,
  zone,
}: When): ReadonlyArray<string> {
  return [
    ...(zone === null || isZone(zone)
      ? []
      : [`${zone} is no time zone: write its IANA name, or null.`]),
    ...(time !== null && until !== null && until <= time
      ? ["A window must end after it starts."]
      : []),
  ]
}

export type Applied = z.infer<typeof AppliedSchema>

/** Whether `zone` is one this machine's calendar knows. */
function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export type Request = z.infer<typeof RequestSchema>

/** What is wrong with the request of the ask `outcomeId`, beyond its schema. */
export function requestFindings(
  request: Request,
  outcomeId: string
): ReadonlyArray<string> {
  const { excerpt, replyBy, happens, replaces } = request
  const whens = [
    ...(replyBy === null ? [] : [replyBy]),
    ...(happens === null
      ? []
      : happens.is === "set"
        ? [happens.at]
        : happens.times),
  ]
  const findings = whens.flatMap(whenFindings)
  findings.push(
    ...mailboxFindings({
      excerpt,
      page: request.page,
      attachments: request.attachments.join("\n"),
    })
  )
  if (replaces === outcomeId) findings.push("An ask can't replace itself.")
  const facts = [
    replyBy,
    happens,
    request.minutes,
    request.mode,
    request.place,
    request.attempts,
    request.ai,
  ]
  if (excerpt === null && facts.some((fact) => fact !== null)) {
    findings.push(
      "With none of the employer's words to quote, what they ask is not known: leave its facts null."
    )
  }
  return findings
}
