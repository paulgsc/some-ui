import { pacificDay, pacificMinutes } from "@some-ui/core-utils"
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
    .regex(/^(?:UTC|[A-Z][A-Za-z_]*(?:\/[A-Z][A-Za-z0-9_+-]*){1,2})$/)
    .nullable(),
})

/**
 * A day an email names, with its time and zone when it gives them, and when
 * a window ends (`until`: "between 1 and 4 PM"). Each is as the email says
 * it, in the email's own zone; `ownDay` says which of my days that is. A zone
 * is an IANA name with its area, in IANA's own case (`America/Los_Angeles` for
 * "Pacific"), or `UTC`, and only beside a time: never an abbreviation, since
 * calendars disagree on whose BST or CST it is.
 */
export const WhenSchema = z.union([DayAlone, Timed])

/** The same as the phone reads it from home: a key a newer home adds is passed over. */
export const WhenReadSchema = z.union([DayAlone.strip(), Timed.strip()])

export type When = z.infer<typeof WhenSchema>

/** Whether `zone` is one this machine's calendar knows, in the case it knows it by, where it calls it by the same name. */
function isZone(zone: string): boolean {
  try {
    const { timeZone } = new Intl.DateTimeFormat("en", {
      timeZone: zone,
    }).resolvedOptions()
    return timeZone === zone || timeZone.toLowerCase() !== zone.toLowerCase()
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

/** When `when` starts on my own clock: its day, and its minutes after midnight. */
export type OwnTime = {
  readonly day: string
  /** Null when it gives no time, or none whose zone is known. */
  readonly minutes: number | null
}

/**
 * When `when` starts in America/Los_Angeles, where I am: worked out only when
 * it has both a time and a zone, else the day it names. A time its clock
 * reads twice, or skips, as clocks change is the earlier of the two instants
 * it could be.
 */
export function ownTime({ day, time, zone }: When): OwnTime {
  if (time === null || zone === null || !isZone(zone)) {
    return { day, minutes: null }
  }
  const wanted = Date.parse(`${day}T${time}:00Z`)
  // Twice, so an offset that changes between the two guesses settles.
  const guess = wanted - (clockIn(zone, wanted) - wanted)
  const instant = guess - (clockIn(zone, guess) - wanted)
  const at = new Date(instant)
  return { day: pacificDay(at), minutes: pacificMinutes(at) }
}

/** When `when` is over on my own clock: a window by its end, else as `ownTime`. */
export const ownEnd = (when: When): OwnTime =>
  when.time === null || when.until === null
    ? ownTime(when)
    : // Midnight at its end is said on the day it closes.
      ownTime({
        ...when,
        time: when.until === "24:00" ? "23:59" : when.until,
        until: null,
      })

const DAY_MINUTES = 24 * 60

/** The sooner first: by day, then by time, a day with no time being its end. */
export const byOwnTime = (a: OwnTime, b: OwnTime): number =>
  a.day.localeCompare(b.day) ||
  (a.minutes ?? DAY_MINUTES) - (b.minutes ?? DAY_MINUTES)

/** The day in America/Los_Angeles that `when` starts on (`ownTime`). */
export const ownDay = (when: When): string => ownTime(when).day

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
