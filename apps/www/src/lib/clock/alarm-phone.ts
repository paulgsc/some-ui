/**
 * The runtime behind Settings' wake alarm switch (Clock epic #3703, C2255):
 * it steps `lib/device-signals/switch` with what the phone answers. Turning
 * it on reads the alarm at once, and what the phone then holds is kept
 * (`./signals-phone`). One per page load; the section reads its snapshot.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { Waiting } from "@some-ui/intent-kit"
import { briefWait } from "@some-ui/intent-kit"

import { keepAndDrain } from "@/lib/clock/signals-phone"
import {
  READ_DEADLINE_MS,
  readAlarmSignal,
  turnAlarm,
} from "@/lib/device-signals"
import type { AlarmSwitch, SwitchEvent } from "@/lib/device-signals/switch"
import { stepSwitch, SWITCH_START } from "@/lib/device-signals/switch"
import { DEVICE_SIGNALS_WORDS as W } from "@/lib/device-signals/words"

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

/**
 * What the screen says while the switch waits on the phone (WT1): reading it
 * and turning it are each one call of at most `READ_DEADLINE_MS`, waited
 * through. Keeping what the phone then holds is after the switch has turned.
 */
export function alarmWaiting(s: AlarmSwitch): Waiting | null {
  switch (s.at) {
    case "reading": {
      return briefWait(W.reading, READ_DEADLINE_MS)
    }
    case "turning": {
      return briefWait(s.on ? W.turningOff : W.turningOn, READ_DEADLINE_MS)
    }
    case "unread":
    case "shown": {
      return null
    }
    default: {
      return assertNever(s)
    }
  }
}
