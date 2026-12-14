/**
 * The runtime that keeps this phone's wake alarm (Clock epic #3703, C2254):
 * the phone itself reads the next alarm, makes each `alarm` record and sends
 * it home, also with the app closed (`lib/device-signals`); this keeps each
 * record the phone holds in Clock's own list, under the same id, and only
 * then lets the phone drop it. The clock lane's send of it then finds home
 * holding it unchanged.
 *
 * - **A look** reads the alarm and keeps what the phone holds: when the page
 *   starts, comes to the front, or hears the alarm change while it runs.
 *   The phone reads nothing while the switch is off.
 * - **The switch** (Settings) is `../device-signals/switch`, stepped with
 *   what the phone answers; turning it on looks at once.
 * - **A record the phone made that Clock won't keep** (one that doesn't
 *   read as an alarm record, or an id already taken by another) stays on
 *   the phone and is reported, never dropped.
 *
 * One per page load, started by the Android app's shell (`ClockSensing`).
 */
import { createListeners } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { MOBILE_APP } from "@/lib/build-profile"
import { isClockRecord } from "@/lib/clock/record"
import { keepClockRecord } from "@/lib/clock/records"
import {
  drainSignals,
  lookAlarm,
  readAlarmSignal,
  turnAlarm,
  watchNextAlarm,
} from "@/lib/device-signals"
import type { AlarmSwitch, SwitchEvent } from "@/lib/device-signals/switch"
import { stepSwitch, SWITCH_START } from "@/lib/device-signals/switch"

const listeners = createListeners()
let current: AlarmSwitch = SWITCH_START

function dispatch(event: SwitchEvent): void {
  const next = stepSwitch(current, event)
  if (next === current) return
  current = next
  listeners.notify()
}

/**
 * The ids of `held` Clock keeps (or already kept as it is), each kept as it
 * goes. One it won't keep is reported and left on the phone.
 */
export function keepHeld(held: ReadonlyArray<unknown>): ReadonlyArray<string> {
  const kept: Array<string> = []
  for (const record of held) {
    const outcome =
      isClockRecord(record) && record.kind === "alarm"
        ? keepClockRecord(record)
        : "malformed"
    if (outcome === "kept" && isClockRecord(record)) kept.push(record.id)
    else
      reportFailure({
        port: "Clock (keep the phone's alarm)",
        error: toIntentError(new Error(`alarm record not kept: ${outcome}`)),
      })
  }
  return kept
}

/** Keeps what the phone answered it holds, then lets the phone drop those. */
async function keepAndDrain(held: ReadonlyArray<unknown>): Promise<void> {
  const kept = keepHeld(held)
  // Ignored: a drain that fails leaves them on the phone, and the next
  // look keeps them again under the same ids, which holds them as they are.
  if (kept.length > 0) await drainSignals(kept)
}

/** One look at a time: a look asked for during one runs once it ends. */
let looking: Promise<void> = Promise.resolve()
function look(): Promise<void> {
  looking = looking.then(async () => {
    const outcome = await lookAlarm()
    if (outcome.status === "succeeded") await keepAndDrain(outcome.value)
  })
  return looking
}

export const wakeAlarmSwitch = (): AlarmSwitch => current

export const subscribeWakeAlarm = listeners.add

/** Reads the switch from the phone, once Settings shows it. */
export async function readWakeAlarm(): Promise<void> {
  const outcome = await readAlarmSignal()
  if (outcome.status === "succeeded")
    dispatch({ type: "read", ...outcome.value })
  else if (outcome.status === "failed")
    dispatch({ type: "failed", problem: outcome.error.summary })
}

/** Turns this phone's wake alarm on or off; on reads and keeps it at once. */
export async function turnWakeAlarm(on: boolean): Promise<void> {
  const before = current
  dispatch({ type: "turn" })
  if (current === before) return
  const outcome = await turnAlarm(on)
  if (outcome.status === "succeeded") {
    dispatch({ type: "turned", on })
    await keepAndDrain(outcome.value)
  } else if (outcome.status === "failed")
    dispatch({ type: "failed", problem: outcome.error.summary })
}

/** Starts looking at the alarm and the page's visibility; returns what stops it. */
export function startReadingAlarm(): () => void {
  if (!MOBILE_APP) return (): void => undefined
  const onVisibility = (): void => {
    if (document.visibilityState === "visible") void look()
  }
  void look()
  const stopWatch = watchNextAlarm(() => {
    void look()
  })
  document.addEventListener("visibilitychange", onVisibility)
  return (): void => {
    stopWatch()
    document.removeEventListener("visibilitychange", onVisibility)
  }
}
