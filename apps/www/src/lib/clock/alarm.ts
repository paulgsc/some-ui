/**
 * When the owner plans to wake, from the next alarm a phone's clock will
 * ring (Clock epic #3703): a plan the phone reads from itself, with no
 * network, kept as an `alarm` record. It is a fact of the day it rings on:
 * the plan wakes the owner then (`./plan`), where it would otherwise guess.
 *
 * - **A reading** is the phone's next alarm, or that none is set. One is kept
 *   only when it differs from the newest kept (`owedAlarm`), so a day adds a
 *   few records at most against Clock's cap.
 * - **The alarm of a day** is the newest reading naming an alarm that day
 *   that no reading taken before it rang said otherwise (`alarmOn`). So an
 *   alarm that rang stays that morning's plan, though the phone's next alarm
 *   has since moved on or none is set; one moved or cancelled before it rang
 *   is not.
 *
 * Every phone paired to home reads the same readings, the newest of any
 * phone holding, so the alarm set on the phone at home plans the day on the
 * phone carried.
 *
 * Pure.
 */
import type { Stamp } from "@/lib/clock/day"
import type { ClockRecord } from "@/lib/clock/record"
import type { Day, Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

/** A reading of the phone's next alarm: the minute it rings, or null when none is set. */
export type AlarmRead = { readonly next: Minute | null }

/** An alarm record. */
type AlarmRecord = Extract<ClockRecord, { readonly kind: "alarm" }>

const isAlarm = (r: ClockRecord): r is AlarmRecord => r.kind === "alarm"

/** The reading `r` keeps. */
const readOf = (r: AlarmRecord): AlarmRead => ({ next: r.body.next ?? null })

/** Whether `a` was read after `b`: by minute, then `seq`, then the record's instant and id. */
const later = (a: AlarmRecord, b: AlarmRecord): boolean =>
  a.body.recordedAt !== b.body.recordedAt
    ? a.body.recordedAt > b.body.recordedAt
    : a.body.seq !== b.body.seq
      ? a.body.seq > b.body.seq
      : a.recordedAt !== b.recordedAt
        ? a.recordedAt > b.recordedAt
        : a.id > b.id

/** `records`' alarm readings, oldest first. */
export function alarmReadings(
  records: ReadonlyArray<ClockRecord>
): ReadonlyArray<AlarmRecord> {
  return records
    .filter(isAlarm)
    .sort((a, b) => (later(a, b) ? 1 : later(b, a) ? -1 : 0))
}

/** The newest reading kept, or undefined before any. */
export const newestAlarm = (
  records: ReadonlyArray<ClockRecord>
): AlarmRead | undefined => {
  const last = alarmReadings(records).at(-1)
  return last === undefined ? undefined : readOf(last)
}

/** Whether `read` is owed a record: none is kept yet, or the newest kept says otherwise. */
export const owedAlarm = (
  newest: AlarmRead | undefined,
  read: AlarmRead
): boolean => newest === undefined || newest.next !== read.next

/**
 * The record that keeps `read`, made at `stamp`, ordered by `seq` among the
 * phone's records (`nextSeq`). Its day is the alarm's, or with none set, the
 * day it was read.
 */
export function alarmRecord(
  read: AlarmRead,
  seq: number,
  stamp: Stamp
): ClockRecord {
  return {
    id: stamp.id,
    kind: "alarm",
    day: dayOf(read.next ?? stamp.now),
    recordedAt: stamp.at,
    body: {
      ...(read.next === null ? {} : { next: read.next }),
      recordedAt: stamp.now,
      seq,
    },
  }
}

/**
 * The minute the owner planned to wake on `day`, by the alarm set for it, or
 * null when none was: the newest reading naming an alarm on `day` that no
 * reading taken after it, and before it rang, said otherwise.
 */
export function alarmOn(
  readings: ReadonlyArray<AlarmRecord>,
  day: Day
): Minute | null {
  let found: Minute | null = null
  readings.forEach((r, i) => {
    const next = r.body.next
    if (next === undefined || dayOf(next) !== day) return
    const overruled = readings
      .slice(i + 1)
      .some((o) => o.body.recordedAt < next && o.body.next !== next)
    if (!overruled) found = next
  })
  return found
}
