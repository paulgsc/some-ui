/**
 * A day's plan (#3703, CLK1): facts first, then Clock's guesses, then practice
 * in the whole hours left free. Pure: the same facts and policy make the same
 * plan, so a kept version can be replayed.
 */
import type { ClockPolicy } from "@/lib/clock/policy"
import type { Cell, Day, DayPlan, Facts, Minute } from "@/lib/clock/types"
import { DAY, STEP, STEPS, weekday } from "@/lib/clock/types"

/**
 * When the owner wakes on `day`, and how long they slept before it: at the
 * alarm set for it, or else when Clock guesses (`./alarm`).
 */
function wakeOn(
  day: Day,
  facts: Facts,
  policy: ClockPolicy
): { readonly wake: number; readonly asleep: number } {
  const shift = facts.shiftOn(day)
  const alarm = facts.alarmOn(day)
  const asleep =
    shift === null ? policy.sleep.offMinutes : policy.sleep.workdayMinutes
  if (alarm !== null) return { wake: alarm - day * DAY, asleep }
  if (shift === null) return { wake: policy.sleep.offWake, asleep }
  const start = shift.from - day * DAY
  return {
    wake: start - policy.driveMinutes - policy.sleep.readyMinutes,
    asleep,
  }
}

/**
 * The most characters (code points) of a note a plan's label carries. The note itself is
 * kept whole in its own record; a kept plan repeats it in each run of its
 * label, so it is cut here to keep a day's plan far under home's cap.
 */
const LABEL_NOTE_MAX = 60

/** `note`, cut by whole characters (never half an emoji) to fit a label. */
function labelOf(note: string): string {
  const chars = Array.from(note)
  return chars.length > LABEL_NOTE_MAX
    ? `${chars.slice(0, LABEL_NOTE_MAX - 1).join("")}…`
    : note
}

/** Whether an appointment's note names one that takes the whole day (a doctor, a dentist). */
export const wholeWord = (
  note: string,
  words: ReadonlyArray<string>
): boolean => words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(note))

const SLEEP: Cell = {
  k: "guess",
  kind: "sleep",
  label: "Sleep",
  predictor: "sleep",
}
const ALARM: Cell = {
  k: "fact",
  kind: "other",
  label: "Alarm",
  source: "alarm",
}
const BEDTIME: Cell = {
  k: "fact",
  kind: "sleep",
  label: "To bed",
  source: "alarm",
}
const DRIVE: Cell = {
  k: "fact",
  kind: "drive",
  label: "Drive",
  source: "shift",
}

/** For a re-plan: practice only from this hour on, with this many hours of the dose already used. */
export type PracticeLeft = {
  readonly fromHour: number
  readonly used: number
}

export function plan(
  day: Day,
  facts: Facts,
  policy: ClockPolicy,
  left: PracticeLeft = { fromHour: 0, used: 0 }
): DayPlan {
  const cells: Array<Cell> = Array.from({ length: STEPS }, () => null)
  const base = day * DAY
  // Minutes relative to the day's midnight; anything outside the day is clipped.
  const put = (from: number, until: number, cell: Cell): void => {
    const a = Math.max(0, Math.round(from / STEP))
    const b = Math.min(STEPS, Math.round(until / STEP))
    for (let i = a; i < b; i++) cells[i] ??= cell
  }
  const rel = (m: Minute): number => m - base
  // A shift can cross midnight either way: yesterday's into today, tomorrow's drive into tonight.
  const shifts = [
    facts.shiftOn(day - 1),
    facts.shiftOn(day),
    facts.shiftOn(day + 1),
  ]

  for (const e of facts.events)
    put(rel(e.from), rel(e.until), {
      k: "fact",
      kind: "appointment",
      label: e.note === "" ? "Appointment" : labelOf(e.note),
      source: "event",
    })
  for (const shift of shifts) {
    if (shift === null) continue
    put(rel(shift.from) - policy.driveMinutes, rel(shift.from), DRIVE)
    put(rel(shift.from), rel(shift.until), {
      k: "fact",
      kind: "work",
      label: "Work",
      source: shift.source,
    })
    put(rel(shift.until), rel(shift.until) + policy.driveMinutes, DRIVE)
  }
  for (const g of facts.games)
    put(rel(g.kickoff), rel(g.kickoff) + g.minutes, {
      k: "fact",
      kind: "leisure",
      label: g.label,
      source: "schedule",
    })

  const today = wakeOn(day, facts, policy)
  const tomorrow = wakeOn(day + 1, facts, policy)
  // The alarm is a fact: a step at the minute it rings, and with one set for
  // tomorrow a step at tonight's bedtime, before any guess. So an alarm heard
  // after the day was planned changes a fact, which offers a re-plan.
  if (facts.alarmOn(day) !== null) put(today.wake, today.wake + STEP, ALARM)
  if (facts.alarmOn(day + 1) !== null) {
    const bed = DAY + tomorrow.wake - tomorrow.asleep
    put(bed, bed + STEP, BEDTIME)
  }
  put(today.wake - today.asleep, today.wake, SLEEP)
  put(DAY + tomorrow.wake - tomorrow.asleep, DAY, SLEEP)
  put(today.wake, today.wake + policy.sleep.readyMinutes, {
    k: "guess",
    kind: "other",
    label: "Getting ready",
    predictor: "sleep",
  })
  for (const shift of shifts) {
    if (shift === null) continue
    const home = rel(shift.until) + policy.driveMinutes
    put(home, home + policy.windDownMinutes, {
      k: "guess",
      kind: "leisure",
      label: "Winding down",
      predictor: "windDown",
    })
  }
  for (const g of facts.games)
    put(
      rel(g.kickoff) - policy.around.game.before,
      rel(g.kickoff) + g.minutes + policy.around.game.after,
      { k: "guess", kind: "leisure", label: "Game day", predictor: "around" }
    )
  const appt = policy.around.appointment
  for (const e of facts.events) {
    if (e.kind !== "appointment") continue
    if (rel(e.until) <= 0 || rel(e.from) >= DAY) continue
    const whole = wholeWord(e.note, appt.wholeDay)
    put(
      whole ? appt.wholeDayFrom : rel(e.from) - appt.before,
      whole ? appt.wholeDayUntil : rel(e.until) + appt.after,
      {
        k: "guess",
        kind: "other",
        label: `Around ${e.note === "" ? "the appointment" : labelOf(e.note)}`,
        predictor: "around",
      }
    )
  }
  for (const s of policy.shows)
    if (s.weekday === weekday(day))
      put(s.from, s.from + s.minutes, {
        k: "guess",
        kind: "leisure",
        label: s.label,
        predictor: "shows",
      })

  // Practice: whole free hours, rotating from the day, at most the dose.
  const { order, perDay, firstHour, lastHour } = policy.dose
  const perHour = 60 / STEP
  let used = left.used
  let turn = day + left.used
  for (
    let h = Math.max(firstHour, left.fromHour);
    h < lastHour && used < perDay;
    h++
  ) {
    const hour = cells.slice(h * perHour, (h + 1) * perHour)
    if (!hour.every((c) => c === null)) continue
    const at = ((turn % order.length) + order.length) % order.length
    turn++
    put(h * 60, (h + 1) * 60, { k: "planned", practice: order[at] ?? order[0] })
    used++
  }
  return cells
}

/** The cell at minute `m` of a plan for the day `m` falls in. */
export function cellOf(dayPlan: DayPlan, m: Minute): Cell {
  const i = Math.floor((((m % DAY) + DAY) % DAY) / STEP)
  return dayPlan[i] ?? null
}
