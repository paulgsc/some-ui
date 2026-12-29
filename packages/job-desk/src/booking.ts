import { z } from "zod"

import { messageOf } from "./ask-id"
import { mailboxFindings, MailLinkSchema } from "./from-mail"
import { MEETING_MODES, PlaceSchema } from "./request"
import { EventIdSchema, parseWith, SentSchema, type Parsed } from "./shared"
import { whenFindings, WhenReadSchema, WhenSchema } from "./when"

/**
 * `some-ui.job-booking/1` (#4550): what one message says of an appointment an
 * ask led to, a member of the family of jobs events read from mail
 * (`./mail`), put in the `outcome` folder as `<id>.json`. One message, one
 * file, so nothing is ever put over another: a confirmation, an updated
 * invite and a cancellation of one step are three, and the newest by when it
 * was sent stands (`standingBooking`). Home takes each as a `step-booking`
 * event, `at` the message's own instant.
 *
 * It is an event of its own, not a new `some-ui.job-step`: that is one a
 * step, the first standing, so a phone from before this would keep showing
 * the first time after a move. It passes over a kind it doesn't know. So a
 * new value of `says` is a new kind of event too.
 */
export const BOOKING_SCHEMA = "some-ui.job-booking/1"

/** What a confirmation says of the appointment, each null when it doesn't. */
const AppointmentSchema = z.strictObject({
  at: WhenSchema.nullable(),
  mode: z.enum(MEETING_MODES).nullable(),
  /** The link that joins it. */
  join: MailLinkSchema.nullable(),
  place: PlaceSchema.nullable(),
})

/**
 * The same as the phone reads it from home's record: a key a newer home adds
 * is passed over. A fact this build can't read makes the whole event one it
 * can't, which home's record says it lacks until a build that reads it does:
 * half of one kept would stay half for good, since the log takes an id once.
 */
export const AppointmentReadSchema = z.object({
  ...AppointmentSchema.shape,
  at: WhenReadSchema.nullable(),
})

export type Appointment = z.infer<typeof AppointmentSchema>

const base = {
  schema: z.literal(BOOKING_SCHEMA),
  /** `booking-<outcomeId>-<message id>` (`bookingId`). */
  id: EventIdSchema,
  /** The ask whose appointment it is. */
  outcomeId: EventIdSchema,
  /**
   * When the message reached Gmail: its `internalDate`, cut to the second, in
   * UTC. Never its `Date:` header, which a sender can set to anything.
   */
  sent: SentSchema.regex(/:\d{2}Z$/),
}

export const JobBookingSchema = z.discriminatedUnion("says", [
  z.strictObject({
    ...base,
    /** It is set, or set anew: the whole appointment as this message has it. */
    says: z.literal("booked"),
    appointment: AppointmentSchema,
  }),
  /** It is off, with no other time to pick: one that offers times is an ask (`replaces`). */
  z.strictObject({ ...base, says: z.literal("cancelled") }),
])

export type JobBooking = z.infer<typeof JobBookingSchema>

export function parseJobBooking(raw: string): Parsed<JobBooking> {
  return parseWith(JobBookingSchema, "a booking read from mail", raw)
}

/** The id of what the Gmail message `messageId` says of `outcomeId`'s appointment. */
export const bookingId = (outcomeId: string, messageId: string): string =>
  `booking-${outcomeId}-${messageId}`

/** The mailbox name of the booking with `id`. */
export const bookingFileName = (id: string): string => `${id}.json`

/** What is wrong with a booking about to be put as `name`, beyond its schema. */
export function bookingFindings(
  file: JobBooking,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  const stem = bookingId(file.outcomeId, "")
  const message = file.id.startsWith(stem) ? file.id.slice(stem.length) : ""
  if (messageOf(`mail-${message}`) !== message) {
    findings.push(`The id must be ${stem} and the Gmail message's id.`)
  }
  if (name !== bookingFileName(file.id)) {
    findings.push(`The file must be named ${bookingFileName(file.id)}.`)
  }
  if (file.says === "booked" && file.appointment.at !== null) {
    findings.push(...whenFindings(file.appointment.at))
  }
  findings.push(...mailboxFindings(file))
  return findings
}

/**
 * The one of a step's bookings that stands, by the rule home and the phone
 * share word for word:
 *
 * 1. The booking with the latest `sent` stands, compared as instants.
 * 2. Of two with the same `sent`, the one with the greater `id` stands,
 *    compared byte by byte.
 * 3. A `sent` is an instant when it is `YYYY-MM-DDTHH:MM:SS`, with or without
 *    a fraction, then `Z`, on a day the calendar has. One whose `sent` is not
 *    stands under every one whose is; of two such, the one with the greater
 *    `id` stands.
 */
export function standingBooking<
  T extends { readonly id: string; readonly sent: string },
>(bookings: ReadonlyArray<T>): T | null {
  const at = ({ sent }: T): number =>
    SentSchema.safeParse(sent).success ? Date.parse(sent) : -Infinity
  return bookings.reduce<T | null>(
    (held, b) =>
      held === null ||
      at(b) > at(held) ||
      (at(b) === at(held) && b.id > held.id)
        ? b
        : held,
    null
  )
}
