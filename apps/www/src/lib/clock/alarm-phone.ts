/**
 * The runtime behind Settings' wake alarm switch (Clock epic #3703, C2255):
 * it steps `lib/device-signals/switch` with what the phone answers. Turning
 * it on reads the alarm at once, and what the phone then holds is kept
 * (`./signals-phone`). One per page load; the section reads its snapshot.
 */
import { createListeners } from "@some-ui/core-utils"

import { keepAndDrain } from "@/lib/clock/signals-phone"
import { readAlarmSignal, turnAlarm } from "@/lib/device-signals"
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
