/**
 * The study screens' sessions in the Android app: the phone's own and home's
 * from every other phone (`./home`). Device build only (`build.paths.ts`);
 * `./index` picks it inline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import { onFront } from "@/lib/home-link/visibility"
import type { SessionRecord } from "@/lib/tenant"

import type { StudySessions } from "./home"
import {
  homeSessionsCopy,
  refreshHomeSessions,
  studySessionsNow,
  subscribeHomeSessions,
} from "./home"

/** `own` with home's beside it, as home last gave them. */
export function useWithHome(own: ReadonlyArray<SessionRecord>): StudySessions {
  const held = useSyncExternalStore(subscribeHomeSessions, homeSessionsCopy)
  return useMemo(() => studySessionsNow(own, held), [own, held])
}

/** Asks home for its sessions as the screen opens and as the app comes back to the front. */
export function useHomeRead(): void {
  useEffect(() => {
    const refresh = (): void => {
      void refreshHomeSessions()
    }
    refresh()
    return onFront(refresh)
  }, [])
}
