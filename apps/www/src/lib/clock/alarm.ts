/**
 * When the owner plans to wake, from the next alarm a phone's clock will
 * ring (Clock epic #3703): a plan the phone reads from itself, with no
 * network, kept as an `alarm` record. It is a fact of the day it rings on:
 * the plan wakes the owner then (`./plan`), where it would otherwise guess.
 *
 * - **A reading** is a phone's next alarm, that none is set, or that the
 *   owner turned the phone's alarm off (`off`, read as none set). The phone
 *   makes each record itself, only when the reading differs from the one it
 *   kept last, so a day adds a few at most against Clock's cap
 *   (`AlarmSignal.java`; `./signals-phone` keeps what it holds). Its day is
 *   the day it was read, so a week's read from home finds the reading that
 *   moved or cancelled an alarm whatever day that alarm was for.
 * - **The alarm of a day** is the earliest alarm standing that day, on any
 *   phone: one no later reading of its phone, taken before it rang, said
 *   otherwise (`alarmOn`). So an alarm that rang stays that morning's plan,
 *   though the phone's next alarm has since moved on or none is set; one
 *   moved or cancelled before it rang is not.
 *
 * Every phone paired to home reads the same readings, so the alarm set on
 * the phone at home plans the day on the phone carried. Each reading names
 * its phone: a phone with no alarm for the day never overrules one with an
 * alarm (`alarmOn`).
 *
 * Pure.
 */
import type { ClockRecord } from "@/lib/clock/record"
import type { Day, Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

export type AlarmRecord = Extract<ClockRecord, { readonly kind: "alarm" }>

const isAlarm = (r: ClockRecord): r is AlarmRecord => r.kind === "alarm"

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

/**
 * The alarms on `day` that `readings` (one phone's, oldest first) name and
 * no later reading taken before each rang said otherwise (an `off` says none
 * is set): each did ring, or will.
 */
function standing(
  readings: ReadonlyArray<AlarmRecord>,
  day: Day
): ReadonlyArray<Minute> {
  return readings.flatMap((r, i) => {
    const next = r.body.next
    if (next === undefined || dayOf(next) !== day) return []
    const overruled = readings
      .slice(i + 1)
      .some((o) => o.body.recordedAt < next && o.body.next !== next)
    return overruled ? [] : [next]
  })
}

/**
 * The minute the owner planned to wake on `day`, or null when no alarm was
 * set for it: the earliest alarm standing that day, on any phone, since
 * each did ring or will. Each phone's readings stand alone, so a phone with
 * no alarm set never overrules one with an alarm, and a later alarm the same
 * day (one that rang second) never moves the wake. A phone uninstalled with
 * its switch on writes no `off`: its last alarm stands for the week home is
 * read over.
 */
export function alarmOn(
  readings: ReadonlyArray<AlarmRecord>,
  day: Day
): Minute | null {
  const byPhone = new Map<string, Array<AlarmRecord>>()
  for (const r of readings) {
    const own = byPhone.get(r.body.phone)
    if (own === undefined) byPhone.set(r.body.phone, [r])
    else own.push(r)
  }
  const alarms = [...byPhone.values()].flatMap((own) => standing(own, day))
  return alarms.length === 0 ? null : Math.min(...alarms)
}
