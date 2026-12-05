/**
 * What the phone keeps about nudges: when the last one went out, and the
 * notification permission as last read from the OS.
 *
 * Its own module because `./native` writes it and `./permission` and
 * `./use-study-nudge` read it without loading the plugin.
 */

import { localStorageOrNull } from "@some-ui/core-utils"

/**
 * Runtime state, not preference, so not in `UserSettings`: the cooldown is a
 * fact about this phone, where quiet hours are about the person.
 */
const LAST_NUDGE_KEY = "some-ui.study-nudge.last-shown.v1"

export function readLastNudgeAt(): string | null {
  try {
    return localStorageOrNull()?.getItem(LAST_NUDGE_KEY) ?? null
  } catch {
    return null
  }
}

export function recordNudgeShown(at: Date): void {
  try {
    localStorageOrNull()?.setItem(LAST_NUDGE_KEY, at.toISOString())
  } catch {
    // Ignored: a refused write (private mode, quota) costs a cooldown, not the feature.
  }
}

/**
 * The Android app's notification permission, as last read from the OS.
 * Android's answer is asynchronous and the settings switch reads it at once, so
 * `./native` writes it here whenever it asks, and `useStudyNudge` asks on
 * mount.
 */
let nativePermission: NotificationPermission = "default"

export function setNativeNudgePermission(
  permission: NotificationPermission
): void {
  nativePermission = permission
}

export function nativeNudgePermission(): NotificationPermission {
  return nativePermission
}
