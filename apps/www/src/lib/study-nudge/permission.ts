/**
 * The phone's notification permission and its "Send a test", for the
 * settings section. Study reminders are the phone's alone (#3691), and its
 * notifications are native (`./native`), loaded lazily so a browser build
 * never carries the plugin.
 *
 * Asking goes through the phone's one permissions path (`askPhone`, as
 * Settings › Permissions and the car's Bluetooth ask), never the plugin's own
 * question, so the wait has its deadline, says what it waits on, and can be
 * let go of (CBT1, #3959). The wait is held here, outside React: the section
 * reads `nudgeAsking` and offers "Not now" (`letGoOfNudgeAsk`).
 */
import { assertNever, createListeners } from "@some-ui/core-utils"

import { askPhone } from "@/lib/phone-permissions"

import type { NudgeDecision } from "./index"
import { setNativeNudgePermission } from "./nudge-record"

/**
 * How asking ended: Android's answer as the section reads it (`denied`
 * when Android may not ask again, so only its settings turn it on;
 * `default` when the person said no this time), `let-go` when the person
 * tapped Not now, or `failed` when Android didn't answer or this build
 * can't ask.
 */
export type NudgeAsk = NotificationPermission | "let-go" | "failed"

/** The ask under way, which Not now lets go of. */
let asking: AbortController | null = null
const listeners = createListeners()

/** Whether the section is waiting on Android's answer. */
export const nudgeAsking = (): boolean => asking !== null

export const subscribeNudgeAsking = listeners.add

/** Lets go of the ask under way: its answer, if one comes, is never read. */
export function letGoOfNudgeAsk(): void {
  if (asking === null) return
  asking.abort()
  asking = null
  listeners.notify()
}

/** From the settings switch, the gesture Android's question wants. */
export async function requestNudgePermission(): Promise<NudgeAsk> {
  asking?.abort()
  const mine = new AbortController()
  asking = mine
  listeners.notify()
  const answer = await askPhone("notifications", mine.signal)
  if (asking === mine) {
    asking = null
    listeners.notify()
  }
  if (mine.signal.aborted) return "let-go"
  if (answer.kind !== "ok") return "failed"
  switch (answer.value) {
    case "granted": {
      setNativeNudgePermission("granted")
      return "granted"
    }
    case "denied": {
      return "default"
    }
    case "blocked":
    case "settings-only": {
      setNativeNudgePermission("denied")
      return "denied"
    }
    default: {
      return assertNever(answer.value)
    }
  }
}

/** Shows a nudge now; whether the OS took it. The cooldown is untouched. */
export async function showTestNudge(
  decision: Extract<NudgeDecision, { kind: "nudge" }>
): Promise<boolean> {
  const { showNativeTestNudge } = await import("./native")
  return showNativeTestNudge(decision).catch(() => false)
}
