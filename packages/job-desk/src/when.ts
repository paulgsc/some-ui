import { pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

/** 24-hour `HH:MM`, on the zone's own clock. */
const TimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)

const DayAlone = z.strictObject({
  day: z.iso.date(),
  time: z.null(),
  until: z.null(),
  zone: z.null(),
})
const Timed = z.strictObject({
  day: z.iso.date(),
  time: TimeSchema,
  /** When a window ends the same day; `24:00` for midnight at its end. */
  until: z.union([TimeSchema, z.literal("24:00")]).nullable(),
  zone: z
    .string()
    .max(64)
    .regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)
    .nullable(),
})

/**
 * A day an email names, with its time and zone when it gives them, and when
 * a window ends (`until`: "between 1 and 4 PM"). Each is as the email says
 * it, in the email's own zone; `ownDay` says which of my days that is. A zone
 * is an IANA name (`America/Los_Angeles` for "Pacific"), and only beside a
 * time.
 */
export const WhenSchema = z.union([DayAlone, Timed])

/** The same as the phone reads it from home: a key a newer home adds is passed over. */
export const WhenReadSchema = z.union([DayAlone.strip(), Timed.strip()])

export type When = z.infer<typeof WhenSchema>

/** Whether `zone` is one this machine's calendar knows. */
function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** What `zone`'s clock reads at `instant`, as if that were UTC. */
function clockIn(zone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(instant)
  const of = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(
    of("year"),
    of("month") - 1,
    of("day"),
    of("hour"),
    of("minute")
  )
}

/**
 * The day in America/Los_Angeles, where I am, that `when` starts on: worked
 * out only when it has both a time and a zone, else the day it names.
 */
export function ownDay({ day, time, zone }: When): string {
  if (time === null || zone === null || !isZone(zone)) return day
  const wanted = Date.parse(`${day}T${time}:00Z`)
  // Twice, so an offset that changes between the two guesses settles.
  const guess = wanted - (clockIn(zone, wanted) - wanted)
  const instant = guess - (clockIn(zone, guess) - wanted)
  return pacificDay(new Date(instant))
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
