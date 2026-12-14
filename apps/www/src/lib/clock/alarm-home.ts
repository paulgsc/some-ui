/**
 * The alarm readings home holds from every phone (`./alarm`), so the alarm
 * set on the phone at home plans the day on the phone carried: asked of home
 * each time a Clock screen opens or the day turns (`refreshHeardAlarms`),
 * about yesterday through tomorrow, and the last answer kept on the phone, so
 * a day planned away from home still knows its alarm. They are home's copies
 * of records the phones keep, so a newer answer replaces the one before. An
 * answer home doesn't give (not paired, away, busy, a refusal) or one that
 * doesn't read leaves the last one, and of two asks in flight only the later
 * one's answer can replace it.
 */
import {
  canonicalJson,
  createListeners,
  isRecord,
  jsonOf,
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { minuteOf } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"
import { askClockRecords } from "@/lib/home-link/clock-read"

const CLOCK_ALARMS_KEY = "some-ui:clock-alarms-heard"

const isAlarmRecord = (v: unknown): v is ClockRecord =>
  isClockRecord(v) && v.kind === "alarm"

const read = onJson(salvageList(isAlarmRecord))
const listeners = createListeners()
let kept: ReadonlyArray<ClockRecord> | null = null
let asking = 0

/** The alarm readings home last gave, oldest first as home ordered them. */
export function heardAlarms(): ReadonlyArray<ClockRecord> {
  kept ??= openKept(localStorageOrNull(), CLOCK_ALARMS_KEY, read, []).value
  return kept
}

export const subscribeHeardAlarms = listeners.add

/** The alarm readings in home's answer, or null when it isn't one. */
export function alarmsOf(body: unknown): ReadonlyArray<ClockRecord> | null {
  if (!isRecord(body) || !Array.isArray(body.records)) return null
  return body.records.filter(isAlarmRecord)
}

/** Asks home for yesterday's through tomorrow's alarm readings and keeps what it says. */
export async function refreshHeardAlarms(): Promise<void> {
  const mine = ++asking
  const today = dayOf(minuteOf(new Date()))
  const asked = await askClockRecords(today - 1, today + 2)
  if (mine !== asking) return
  if (asked.kind !== "answered" || asked.answer.status !== 200) return
  const alarms = alarmsOf(jsonOf(asked.answer.body))
  if (alarms === null) return
  if (canonicalJson(alarms) === canonicalJson(heardAlarms())) return
  writeKept(localStorageOrNull(), CLOCK_ALARMS_KEY, alarms, read)
  kept = alarms
  listeners.notify()
}
