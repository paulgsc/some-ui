/**
 * The `outcome` folder's kinds (README, "What a put must satisfy"): the
 * family of jobs events the mail pass (`packages/job-desk/MAIL.md`) reads
 * from the owner's mail (C1940), one file per message, which the routine
 * puts and home takes into the Jobs record (#3789):
 *
 * - `some-ui.job-outcome/1`, `outcome-<id>.json`: a reply to an application;
 * - `some-ui.job-application/1`, `applied-<id>.json`: an application a
 *   board's confirmation email records (`also`);
 * - `some-ui.job-waiting/1`, `waiting-<id>.json`: a reply that waits on the
 *   owner but answers no application the pass can name (`also`);
 * - `some-ui.job-step/1`, `step-<outcomeId>.json`: what the owner's mail
 *   showed of a step they left owed past its day (JOBMAIL-ACT; `also`), one
 *   per step rather than per message;
 * - `some-ui.job-booking/1`, `booking-<outcomeId>-<message id>.json`: what a
 *   message says of an appointment an ask led to, booked or called off
 *   (#4550; `also`);
 * - `some-ui.job-going-on/1`, `going-on-<id>.json`: news that an application
 *   goes on, asking nothing (#4607; `also`);
 * - `some-ui.job-ties/1`, `ties-<message id>.json`: what ties a message to
 *   others, as codes (#4720; `also`);
 * - `some-ui.job-suggestion/1`, `suggestion-<id>.json`: a job a board
 *   suggested, which the owner didn't apply to (#4721; `also`).
 *
 * The shapes are `MailEventSchema`'s members in `@some-ui/job-desk`
 * (`packages/job-desk/src/mail.ts`), which this Worker does not import
 * (it has no workspace dependency, #2112); it holds the same keys and the
 * same words, and `__tests__/core.test.ts` puts job-desk's own samples. Every
 * kind's scan (`shapeRefusal`) also refuses a Drive link, a `data:` URI or a
 * long encoded run anywhere in the text, which the schema does not: the
 * run's fixed notes and a posting's fingerprint carry none. An outcome's
 * fingerprint is also held tighter than the schema's: three parts, each one
 * line of at most 300 characters (`isFingerprint`).
 *
 * - MB2: loosening this refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import {
  EVENT_ID,
  isCalendarDay,
  isFingerprint,
  isLine,
  isPlainlyWritten,
  isRecord,
  shapeRefusal,
} from "./shape-checks"

/** `outcome-<id>.json`, the id the body carries. */
export const OUTCOME_NAME = /^outcome-[A-Za-z0-9_-]{1,64}\.json$/

const OUTCOME_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "fingerprint",
  "outcome",
  "on",
  "sent",
  "note",
])

/** `OUTCOMES` in `@some-ui/job-desk`'s `decisions.ts`, word for word. */
const OUTCOMES: ReadonlySet<unknown> = new Set([
  "viewed",
  "reply",
  "screen",
  "interview",
  "offer",
  "rejected",
  "no-reply-30d",
])

/** `SENT` in job-desk: an instant in UTC, to the second or finer. */
const SENT =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?Z$/
/** `MAX_OUTCOME_NOTE` in job-desk, counted as JavaScript counts a string. */
const MAX_NOTE = 200

/**
 * README, "What a put must satisfy": an outcome read from a reply is its
 * id, the application's fingerprint, one of the record's outcomes, the day
 * and instant the reply was sent, and a short note, and nothing else: no
 * words of the email.
 */
export function outcomeRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    OUTCOME_KEYS,
    "an outcome carries no audio",
    "an outcome names no Drive file",
    "job outcome"
  )
  if (shape !== null) return shape
  if (typeof body.id !== "string" || !EVENT_ID.test(body.id)) {
    return "id must be the outcome's event id"
  }
  if (name !== `outcome-${body.id}.json`) {
    return "the name must carry the outcome's id"
  }
  if (!isFingerprint(body.fingerprint)) {
    return "fingerprint must name the application"
  }
  if (!OUTCOMES.has(body.outcome)) {
    return "outcome must be one the record holds"
  }
  if (!isCalendarDay(body.on)) {
    return "on must be the day the reply was sent"
  }
  if (
    typeof body.sent !== "string" ||
    !SENT.test(body.sent) ||
    !isCalendarDay(body.sent.slice(0, 10))
  ) {
    return "sent must be when the reply was sent, in UTC"
  }
  if (typeof body.note !== "string" || body.note.length > MAX_NOTE) {
    return `note must be at most ${String(MAX_NOTE)} characters`
  }
  return null
}

/** `applied-<id>.json`, the id the body carries. */
export const APPLIED_NAME = /^applied-[A-Za-z0-9_-]{1,64}\.json$/

/** `waiting-<id>.json`, the id the body carries. */
export const WAITING_NAME = /^waiting-[A-Za-z0-9_-]{1,64}\.json$/

const APPLIED_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "fingerprint",
  "company",
  "title",
  "location",
  "board",
  "on",
  "sent",
  "note",
])

const WAITING_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "company",
  "outcome",
  "on",
  "sent",
  "note",
])

/** `BOARDS` in job-desk's `application.ts`, word for word. */
const BOARDS: ReadonlySet<unknown> = new Set([
  "indeed",
  "linkedin",
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "other",
])

/** `WAITING_OUTCOMES` in job-desk's `waiting.ts`: never a rejection or a viewed. */
const WAITING_OUTCOMES: ReadonlySet<unknown> = new Set([
  "reply",
  "screen",
  "interview",
  "offer",
])

/** `APPLIED_NOTE` in job-desk's `application.ts`. */
const APPLIED_NOTE = "Applied, by email"

/** `MAX_APPLIED_PART` in job-desk. */
const MAX_PART = 200

/** One part of job-desk's `fingerprint()`, which this Worker cannot import. */
function fingerprintPart(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() || "-"
  )
}

/** The id, the name, the day and the instant every mail event carries, as an outcome's are held. */
function stampRefusal(
  body: Readonly<Record<string, unknown>>,
  name: string,
  prefix: string,
  what: string
): string | null {
  if (typeof body.id !== "string" || !EVENT_ID.test(body.id)) {
    return `id must be the ${what}'s event id`
  }
  if (name !== `${prefix}${body.id}.json`) {
    return `the name must carry the ${what}'s id`
  }
  if (!isCalendarDay(body.on)) {
    return "on must be the day the message was sent"
  }
  if (
    typeof body.sent !== "string" ||
    !SENT.test(body.sent) ||
    !isCalendarDay(body.sent.slice(0, 10))
  ) {
    return "sent must be when the message was sent, in UTC"
  }
  return null
}

/**
 * README, "What a put must satisfy": an application read from a board's
 * confirmation is its id, the posting's company, title and place as the
 * confirmation names them, their fingerprint, the board, the day and
 * instant it was sent, and the one fixed note, and nothing else: no words of
 * the email and no person's name.
 */
export function applicationRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    APPLIED_KEYS,
    "an application carries no audio",
    "an application names no Drive file",
    "job application"
  )
  if (shape !== null) return shape
  const stamp = stampRefusal(body, name, "applied-", "application")
  if (stamp !== null) return stamp
  const { company, title, location } = body
  if (
    !isLine(company, MAX_PART) ||
    !isLine(title, MAX_PART) ||
    !isLine(location, MAX_PART)
  ) {
    return `company, title and location must each be 1 to ${String(MAX_PART)} characters`
  }
  const expected = [company, title, location].map(fingerprintPart).join("|")
  if (body.fingerprint !== expected) {
    return "fingerprint must be the posting's company, title and location"
  }
  if (!BOARDS.has(body.board)) {
    return "board must be one the record names"
  }
  if (body.note !== APPLIED_NOTE) {
    return `note must be ${JSON.stringify(APPLIED_NOTE)}`
  }
  return null
}

/**
 * README, "What a put must satisfy": a reply that waits on the owner but
 * answers no application the pass can name is its id, the company, what it
 * asks (never a rejection or a viewed), the day and instant it was sent, and
 * a short note, and nothing else.
 */
export function waitingRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    WAITING_KEYS,
    "a reply carries no audio",
    "a reply names no Drive file",
    "reply that waits"
  )
  if (shape !== null) return shape
  const stamp = stampRefusal(body, name, "waiting-", "reply")
  if (stamp !== null) return stamp
  if (!isLine(body.company, MAX_PART)) {
    return `company must be 1 to ${String(MAX_PART)} characters`
  }
  if (!WAITING_OUTCOMES.has(body.outcome)) {
    return "outcome must be one that waits on the owner"
  }
  // Counted in code points, as job-desk's zod `.max` counts them.
  if (typeof body.note !== "string" || [...body.note].length > MAX_NOTE) {
    return `note must be at most ${String(MAX_NOTE)} characters`
  }
  return null
}

/** `going-on-<id>.json`, the id the body carries. */
export const GOING_ON_NAME = /^going-on-[A-Za-z0-9_-]{1,64}\.json$/

const GOING_ON_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "fingerprint",
  "on",
  "sent",
])

/**
 * README, "What a put must satisfy": news that an application goes on is its
 * id, the application's fingerprint, and the day and instant it was sent, and
 * nothing else: no words of the email.
 */
export function goingOnRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    GOING_ON_KEYS,
    "news carries no audio",
    "news names no Drive file",
    "news that an application goes on"
  )
  if (shape !== null) return shape
  if (!isFingerprint(body.fingerprint)) {
    return "fingerprint must name the application"
  }
  return stampRefusal(body, name, "going-on-", "news")
}

/** `ties-<message id>.json`: the id the body carries, and `.json`. */
export const TIES_NAME = /^ties-[0-9a-f]{1,32}\.json$/

const TIES_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "on",
  "sent",
  "role",
  "cleaned",
  "sender",
  "ties",
])
/** `CodeSchema` in job-desk's `ties.ts`. */
const CODE = /^[0-9a-f]{16}$/
const TIE_KINDS: ReadonlySet<unknown> = new Set([
  "thread",
  "meeting",
  "link",
  "posting",
])
const MAX_TIES = 12

const isCode = (value: unknown): boolean =>
  typeof value === "string" && CODE.test(value)

const hasOnly = (
  value: unknown,
  ...keys: ReadonlyArray<string>
): value is Readonly<Record<string, unknown>> =>
  isRecord(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key))

/**
 * README, "What a put must satisfy": what ties an email to others is its id,
 * when it was sent, the job it names, and codes of what it may share with
 * another: no address, link or other word of the email.
 */
export function tiesRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    TIES_KEYS,
    "ties carry no audio",
    "ties name no Drive file",
    "file of ties"
  )
  if (shape !== null) return shape
  // So no key given twice carries a word of the email past the checks below.
  if (!isPlainlyWritten(text, body)) {
    return "ties must be written plainly, each key once"
  }
  const { role, cleaned, sender, ties } = body
  if (role !== null && !isLine(role, MAX_PART)) {
    return "role must be the job the email names, or null"
  }
  if (cleaned !== 1) return "cleaned must be 1"
  if (
    sender !== null &&
    !(
      hasOnly(sender, "site", "isLikeName") &&
      isCode(sender.site) &&
      typeof sender.isLikeName === "boolean"
    )
  ) {
    return "sender must be its domain's code and whether it reads like the company, or null"
  }
  if (
    !Array.isArray(ties) ||
    ties.length > MAX_TIES ||
    !ties.every(
      (tie) =>
        hasOnly(tie, "is", "code") && TIE_KINDS.has(tie.is) && isCode(tie.code)
    )
  ) {
    return "ties must each be a kind and its code"
  }
  return stampRefusal(body, name, "", "email")
}

/** `suggestion-<id>.json`, the id the body carries. */
export const SUGGESTION_NAME = /^suggestion-[A-Za-z0-9_-]{1,64}\.json$/

const SUGGESTION_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "company",
  "title",
  "location",
  "pay",
  "board",
  "on",
  "sent",
])

const SUM = String.raw`\$\d{1,3}(?:,?\d{3})*(?:\.\d{1,2})?[KkMm]?`
const UNIT = String.raw`(?:\/(?:hr|hour|day|wk|week|mo|month|yr|year)| (?:an?|per) (?:hour|day|week|month|year))`
/** `SUGGESTED_PAY` in job-desk's `suggestion.ts`: sums and their units, never words. */
const SUGGESTED_PAY = new RegExp(
  String.raw`^(?:(?:From|Up to) )?${SUM}${UNIT}?(?:(?: ?[-–—] ?| to )${SUM}${UNIT}?)?$`
)
const MAX_PAY = 60

/** `SUGGESTION_ID` in job-desk: `mail-` and the Gmail message's id, so no word fits in one. */
const SUGGESTION_ID = /^mail-[0-9a-f]{1,32}(?:-a[2-9])?$/

/** What a suggested job says of itself, in its file and in home's index alike. */
export const SUGGESTED: Readonly<Record<string, (value: unknown) => boolean>> =
  {
    id: (value) => typeof value === "string" && SUGGESTION_ID.test(value),
    company: (value) => isLine(value, MAX_PART),
    title: (value) => isLine(value, MAX_PART),
    location: (value) => isLine(value, MAX_PART),
    pay: (value) =>
      value === null ||
      (typeof value === "string" &&
        value.length <= MAX_PAY &&
        SUGGESTED_PAY.test(value)),
    board: (value) => BOARDS.has(value),
  }

/**
 * README, "What a put must satisfy": a job a board suggested is its id, the
 * job's company, title and place as the email names them, its pay as sums
 * alone or null, the board, and the day and instant it was sent, and nothing
 * else: no link and no other word of the email.
 */
export function suggestionRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    SUGGESTION_KEYS,
    "a suggested job carries no audio",
    "a suggested job names no Drive file",
    "suggested job"
  )
  if (shape !== null) return shape
  // A key given twice would keep, in the bytes, a value nothing here read.
  if (!isPlainlyWritten(text, body) && text !== `${JSON.stringify(body)}\n`) {
    return "a suggested job is written as JSON.stringify writes it"
  }
  const stamp = stampRefusal(body, name, "suggestion-", "suggested job")
  if (stamp !== null) return stamp
  const wrong = Object.entries(SUGGESTED).find(
    ([key, holds]) => !holds(body[key])
  )
  return wrong === undefined ? null : `a suggested job's ${wrong[0]} is wrong`
}

/** `step-<outcomeId>.json`: the id the body carries is `step-<outcomeId>`. */
export const STEP_NAME = /^step-[A-Za-z0-9_-]{1,64}\.json$/

const STEP_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "outcomeId",
  "due",
  "settled",
  "on",
  "evidence",
])

/** `JobStepSchema` in job-desk's `step.ts`: what each settlement may carry as evidence. */
const STEP_EVIDENCE: Readonly<Record<string, ReadonlySet<unknown>>> = {
  scheduled: new Set(["booking", "invite"]),
  done: new Set(["completed"]),
  lapsed: new Set([undefined]),
}

/**
 * README, "What a put must satisfy": a step settled from mail is its id
 * (`step-` and the reply's), the reply it settles, the day it fell due, how
 * it settled (scheduled, done or lapsed), what showed it (none for a lapse),
 * and a day only on a scheduled one, and nothing else: no words of any email.
 */
export function stepRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    STEP_KEYS,
    "a step carries no audio",
    "a step names no Drive file",
    "step settled from mail"
  )
  if (shape !== null) return shape
  if (typeof body.outcomeId !== "string" || !EVENT_ID.test(body.outcomeId)) {
    return "outcomeId must be the event id of the reply whose step it settles"
  }
  if (body.id !== `step-${body.outcomeId}` || !EVENT_ID.test(body.id)) {
    return "id must be step- and the reply's id"
  }
  if (name !== `${body.id}.json`) {
    return "the name must carry the step's id"
  }
  if (!isCalendarDay(body.due)) {
    return "due must be the day the step fell due"
  }
  const settled = typeof body.settled === "string" ? body.settled : ""
  const evidence = Object.hasOwn(STEP_EVIDENCE, settled)
    ? STEP_EVIDENCE[settled]
    : undefined
  if (evidence === undefined) {
    return "settled must be scheduled, done or lapsed"
  }
  if (!evidence.has(body.evidence)) {
    return "evidence must be what showed it: a booking or an invite for a scheduled step, a completion for a done one, none for a lapse"
  }
  if (
    body.on !== undefined &&
    (settled !== "scheduled" || !isCalendarDay(body.on))
  ) {
    return "on must be the day a scheduled step is booked for, and only on one"
  }
  return null
}

/** `booking-<outcomeId>-<message id>.json`, the id the body carries. */
export const BOOKING_NAME = /^booking-[A-Za-z0-9_-]{1,56}\.json$/

const BOOKING_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "outcomeId",
  "sent",
  "says",
  "appointment",
])

/** `WhenSchema`'s times and zones in job-desk's `when.ts`; a window may end at `24:00`. */
const CLOCK_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const ZONE = /^(?:UTC|[A-Z][A-Za-z_]*(?:\/[A-Z][A-Za-z0-9_+-]*){1,2})$/
const ZONE_MAX = 64
/** `MailLinkSchema` in job-desk's `from-mail.ts`: visible ASCII, no backslash. */
const MAIL_LINK = /^https:\/\/(?!\/)[!-[\]-~]+$/
const MAIL_LINK_MAX = 2_048
/** `PlaceSchema` in job-desk's `request.ts`. */
const PLACE_MAX = 200
const MEETING_MODES: ReadonlySet<unknown> = new Set([
  "video",
  "phone",
  "in-person",
])

const isClockTime = (value: unknown): value is string =>
  typeof value === "string" && CLOCK_TIME.test(value)

/** A day as an email names it, with its time, a window's end and its zone beside a time alone. */
function isWhen(value: unknown): boolean {
  if (!isRecord(value) || Object.keys(value).length !== 4) return false
  const { day, time, until, zone } = value
  if (!isCalendarDay(day)) return false
  if (time === null) return until === null && zone === null
  return (
    isClockTime(time) &&
    (until === null || until === "24:00" || isClockTime(until)) &&
    (zone === null ||
      (typeof zone === "string" && zone.length <= ZONE_MAX && ZONE.test(zone)))
  )
}

function isMailLink(value: unknown): boolean {
  return (
    typeof value === "string" &&
    value.length <= MAIL_LINK_MAX &&
    MAIL_LINK.test(value) &&
    URL.canParse(value)
  )
}

/**
 * `AppointmentSchema`'s parts in job-desk's `booking.ts`, each there, and
 * what each takes when it isn't null: one job-desk can't read would stop
 * every later run that fetches it (#4555, gate 6).
 */
const APPOINTMENT: Readonly<Record<string, (value: unknown) => boolean>> = {
  at: isWhen,
  mode: (value) => MEETING_MODES.has(value),
  join: isMailLink,
  place: (value) => isLine(value, PLACE_MAX),
}

/**
 * README, "What a put must satisfy": a booking read from mail is its id
 * (`booking-`, the ask's and the message's), the ask, when Gmail received the
 * message, whether it says booked or cancelled, and only on one booked the
 * appointment. Of the email it holds the place's words and
 * the joining link alone.
 */
export function bookingRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    BOOKING_KEYS,
    "a booking carries no audio",
    "a booking names no Drive file",
    "booking read from mail"
  )
  if (shape !== null) return shape
  if (typeof body.outcomeId !== "string" || !EVENT_ID.test(body.outcomeId)) {
    return "outcomeId must be the event id of the ask"
  }
  if (
    typeof body.id !== "string" ||
    !EVENT_ID.test(body.id) ||
    !body.id.startsWith(`booking-${body.outcomeId}-`)
  ) {
    return "id must be booking-, the ask's id and the message's"
  }
  if (name !== `${body.id}.json`) {
    return "the name must carry the booking's id"
  }
  if (
    typeof body.sent !== "string" ||
    !SENT.test(body.sent) ||
    body.sent.includes(".") ||
    !isCalendarDay(body.sent.slice(0, 10))
  ) {
    return "sent must be when Gmail received the message, in UTC to the second"
  }
  const { says, appointment } = body
  if (says === "cancelled" && appointment === undefined) return null
  if (
    says !== "booked" ||
    !isRecord(appointment) ||
    Object.keys(appointment).length !== Object.keys(APPOINTMENT).length ||
    !Object.keys(APPOINTMENT).every((key) => Object.hasOwn(appointment, key))
  ) {
    return "a booking says cancelled, or booked with its appointment's at, mode, join and place"
  }
  const wrong = Object.entries(APPOINTMENT).find(
    ([key, takes]) => appointment[key] !== null && !takes(appointment[key])
  )
  return wrong === undefined
    ? null
    : `the appointment's ${wrong[0]} must be null or as job-desk's AppointmentSchema has it`
}
