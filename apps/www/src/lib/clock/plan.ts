/**
 * A day's plan (#3703, CLK1): facts first, then Clock's guesses, then practice
 * in the whole hours left free. Pure: the same facts and policy make the same
 * plan, so a kept version can be replayed.
 *
 * The epoch's day 0 is a Monday, so a day's weekday is `day mod 7`.
 */
import type { ClockPolicy } from "@/lib/clock/policy"
import type { Cell, Day, DayPlan, Facts, Minute } from "@/lib/clock/types"
import { DAY, STEP, STEPS } from "@/lib/clock/types"

const weekday = (day: Day): number => ((day % 7) + 7) % 7

/** When Clock guesses the owner wakes on `day`, and how long they slept before it. */
function wakeOn(
  day: Day,
  facts: Facts,
  policy: ClockPolicy
): { readonly wake: number; readonly asleep: number } {
  const shift = facts.shiftOn(day)
  if (shift === null)
    return { wake: policy.sleep.offWake, asleep: policy.sleep.offMinutes }
  const start = shift.from - day * DAY
  return {
    wake: start - policy.driveMinutes - policy.sleep.readyMinutes,
    asleep: policy.sleep.workdayMinutes,
  }
}

const wholeWord = (note: string, words: ReadonlyArray<string>): boolean =>
  words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(note))

export function plan(day: Day, facts: Facts, policy: ClockPolicy): DayPlan {
  const cells: Array<Cell> = Array.from({ length: STEPS }, () => null)
  const base = day * DAY
  // Minutes relative to the day's midnight; anything outside the day is clipped.
  const put = (from: number, until: number, cell: Cell): void => {
    const a = Math.max(0, Math.round(from / STEP))
    const b = Math.min(STEPS, Math.round(until / STEP))
    for (let i = a; i < b; i++) cells[i] ??= cell
  }
  const rel = (m: Minute): number => m - base

  // Facts.
  for (const e of facts.events)
    put(rel(e.from), rel(e.until), {
      k: "fact",
      kind: "appointment",
      label: e.note === "" ? "Appointment" : e.note,
      source: "event",
    })
  const shift = facts.shiftOn(day)
  if (shift !== null) {
    const drive: Cell = {
      k: "fact",
      kind: "drive",
      label: "Drive",
      source: "shift",
    }
    put(rel(shift.from) - policy.driveMinutes, rel(shift.from), drive)
    put(rel(shift.from), rel(shift.until), {
      k: "fact",
      kind: "work",
      label: "Work",
      source: shift.source,
    })
    put(rel(shift.until), rel(shift.until) + policy.driveMinutes, drive)
  }
  for (const g of facts.games)
    put(rel(g.kickoff), rel(g.kickoff) + g.minutes, {
      k: "fact",
      kind: "leisure",
      label: "Niners game",
      source: "schedule",
    })

  // Guesses.
  const today = wakeOn(day, facts, policy)
  const tomorrow = wakeOn(day + 1, facts, policy)
  put(today.wake - today.asleep, today.wake, {
    k: "guess",
    kind: "sleep",
    label: "Sleep",
    predictor: "sleep",
  })
  put(DAY + tomorrow.wake - tomorrow.asleep, DAY, {
    k: "guess",
    kind: "sleep",
    label: "Sleep",
    predictor: "sleep",
  })
  put(today.wake, today.wake + policy.sleep.readyMinutes, {
    k: "guess",
    kind: "other",
    label: "Getting ready",
    predictor: "sleep",
  })
  if (shift !== null) {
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
        label: `Around ${e.note === "" ? "the appointment" : e.note}`,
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

  // Practice: whole free hours, rotating, at most the dose.
  const { order, perDay, firstHour, lastHour } = policy.dose
  const perHour = 60 / STEP
  let used = 0
  let turn = day
  for (let h = firstHour; h < lastHour && used < perDay; h++) {
    const hour = cells.slice(h * perHour, (h + 1) * perHour)
    if (!hour.every((c) => c === null)) continue
    const practice =
      order[((turn % order.length) + order.length) % order.length]
    turn++
    put(h * 60, (h + 1) * 60, { k: "planned", practice })
    used++
  }
  return cells
}

/** The cell at minute `m` of a plan for the day `m` falls in. */
export function cellOf(dayPlan: DayPlan, m: Minute): Cell {
  const i = Math.floor((((m % DAY) + DAY) % DAY) / STEP)
  return dayPlan[i] ?? null
}
