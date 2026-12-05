/**
 * The phone's notification permission and its "Send a test", for the
 * settings section. Study reminders are the phone's alone (#3691), and its
 * notifications are native (`./native`), loaded lazily so a browser build
 * never carries the plugin.
 */

import type { NudgeDecision } from "./index"
import { nativeNudgePermission } from "./nudge-record"

/** As last read from the OS: Android answers asynchronously. */
export function nudgePermission(): NotificationPermission {
  return nativeNudgePermission()
}

/** From the settings switch, the gesture Android's prompt wants. */
export async function requestNudgePermission(): Promise<NotificationPermission> {
  const { requestNativePermission } = await import("./native")
  return requestNativePermission().catch((): NotificationPermission => "denied")
}

/** Shows a nudge now; whether the OS took it. The cooldown is untouched. */
export async function showTestNudge(
  decision: Extract<NudgeDecision, { kind: "nudge" }>
): Promise<boolean> {
  const { showNativeTestNudge } = await import("./native")
  return showNativeTestNudge(decision).catch(() => false)
}
