/**
 * The signal records home holds from every phone (`./signals`), so the alarm
 * set on the phone at home plans the day on the phone carried: asked of home
 * each time a Clock screen opens or the day turns (`refreshHeardSignals`),
 * about the last week through tomorrow (Over time's phone use reads the
 * week), and the last answer kept on the phone, so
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

import type { SignalRecord } from "@/lib/clock/signals"
import { isSignalRecord } from "@/lib/clock/signals"
import { minuteOf } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"
import { USAGE_DAYS } from "@/lib/clock/usage"
import { askClockRecords } from "@/lib/home-link/clock-read"

const CLOCK_SIGNALS_KEY = "some-ui:clock-signals-heard"

/** How many days back a read reaches: the week Over time sums phone use over. */
const HEARD_BACK = USAGE_DAYS

const read = onJson(salvageList(isSignalRecord))
const listeners = createListeners()
let kept: ReadonlyArray<SignalRecord> | null = null
let asking = 0

/** The signal records home last gave, oldest first as home ordered them. */
export function heardSignals(): ReadonlyArray<SignalRecord> {
  kept ??= openKept(localStorageOrNull(), CLOCK_SIGNALS_KEY, read, []).value
  return kept
}

export const subscribeHeardSignals = listeners.add

/** The signal records in home's answer, or null when it isn't one. */
function signalsOf(body: unknown): ReadonlyArray<SignalRecord> | null {
  if (!isRecord(body) || !Array.isArray(body.records)) return null
  return body.records.filter(isSignalRecord)
}

/** Asks home for the last week's through tomorrow's signal records and keeps what it says. */
export async function refreshHeardSignals(): Promise<void> {
  const mine = ++asking
  const today = dayOf(minuteOf(new Date()))
  const asked = await askClockRecords(today - HEARD_BACK, today + 2)
  if (mine !== asking) return
  if (asked.kind !== "answered" || asked.answer.status !== 200) return
  const signals = signalsOf(jsonOf(asked.answer.body))
  if (signals === null) return
  if (canonicalJson(signals) === canonicalJson(heardSignals())) return
  writeKept(localStorageOrNull(), CLOCK_SIGNALS_KEY, signals, read)
  kept = signals
  listeners.notify()
}
