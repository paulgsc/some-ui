/**
 * The signal records home holds from every phone (`./signals`), so the alarm
 * set on the phone at home plans the day on the phone carried: asked of home
 * each time a Clock screen opens, the day turns or the time zone changes
 * (`refreshHeardSignals`),
 * about the last week through tomorrow, and the last answer kept on the phone, so
 * a day planned away from home still knows its alarm. They are home's copies
 * of records the phones keep, so a newer answer replaces the one before. An
 * answer home doesn't give (not paired, away, busy, a refusal) or one that
 * doesn't read leaves the last one, and of two asks in flight only the later
 * one's answer can replace it.
 */
import { isRecord, onJson, salvageList } from "@some-ui/core-utils"

import type { SignalRecord } from "@/lib/clock/signals"
import { isSignalRecord } from "@/lib/clock/signals"
import { minuteOf } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"
import { askClockRecords } from "@/lib/home-link/clock-read"
import { keptAnswer } from "@/lib/home-link/kept-answer"

/** How many days back a read reaches: a reading's day is the day it was read, so a week finds one that moved or cancelled an alarm set up to a week ahead. */
const HEARD_BACK = 7

const signals = keptAnswer<ReadonlyArray<SignalRecord>>({
  key: "some-ui:clock-signals-heard",
  read: onJson(salvageList(isSignalRecord)),
  empty: [],
  ask: () => {
    const today = dayOf(minuteOf(new Date()))
    return askClockRecords(today - HEARD_BACK, today + 2)
  },
  parse: (body) =>
    isRecord(body) && Array.isArray(body.records)
      ? body.records.filter(isSignalRecord)
      : null,
})

/** The signal records home last gave, oldest first as home ordered them. */
export const heardSignals = signals.value

export const subscribeHeardSignals = signals.subscribe

/** Asks home for the last week's through tomorrow's signal records and keeps what it says (`keptAnswer`). */
export const refreshHeardSignals = signals.refresh
