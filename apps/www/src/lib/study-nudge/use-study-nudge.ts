/**
 * Study reminders, on the phone only (the owner, 2026-12-05: "Phone only,
 * retire presence and the web nudge"; #3691).
 *
 * A timer cannot run with the app off screen, so the next nudge is handed to
 * the OS on the way out and taken back on the way in (`./native`,
 * `./schedule`). The browser builds nudge nothing: this hook does nothing
 * there.
 */

import { useEffect, useEffectEvent } from "react"

import { useStudySessionsKnown } from "@/lib/study-sessions"
import { useSettings } from "@/lib/tenant"

import type { NudgePreferences } from "./index"
import { DEFAULT_NUDGE_PREFERENCES } from "./index"
import { readLastNudgeAt } from "./nudge-record"

export function useStudyNudge(): void {
  const { sessions } = useStudySessionsKnown()
  const { data: settings } = useSettings()

  const preferences: NudgePreferences =
    settings?.notifications ?? DEFAULT_NUDGE_PREFERENCES

  // What leaving the screen schedules from: the latest sessions and
  // preferences, read when it happens, so the listener is installed once.
  const nudgeInput = useEffectEvent(() => ({
    sessions,
    preferences,
    lastNudgeAt: readLastNudgeAt(),
  }))

  useEffect(() => {
    if (import.meta.env.VITE_DEVICE_BACKEND !== "true") return undefined
    let cancelled = false

    const onVisibility = async (): Promise<void> => {
      const native = await import("./native")
      if (cancelled) return
      if (document.visibilityState === "visible") {
        await native.reconcileNativeNudge(new Date())
        return
      }
      // With Clock's day when the owner uses Clock (CLK10).
      const { planNext } = await import("./plan-next")
      await native.scheduleNativeNudge(planNext(nudgeInput(), new Date()))
    }

    void import("./native").then(async (native) => {
      if (cancelled) return
      native.listenForNudgeTaps()
      await native.refreshNativePermission()
      await native.reconcileNativeNudge(new Date())
    })
    const listener = (): void => void onVisibility()
    document.addEventListener("visibilitychange", listener)
    return (): void => {
      cancelled = true
      document.removeEventListener("visibilitychange", listener)
    }
  }, [])
}
