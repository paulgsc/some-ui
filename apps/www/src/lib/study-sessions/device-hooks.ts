/**
 * The study screens' sessions in the Android app: the phone's own and home's
 * from every other phone (`./home`). Device build only (`build.paths.ts`);
 * `./index` picks it inline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react"

import { usePairing } from "@/lib/home-link"
import { whileWatched } from "@/lib/home-link/moved"
import type { SessionRecord } from "@/lib/tenant"
import { useSessions } from "@/lib/tenant"

import type { StudySessions } from "./home"
import {
  homeSessionsCopy,
  refreshHomeSessions,
  studySessionsUnder,
  subscribeHomeSessions,
} from "./home"

const NONE: ReadonlyArray<SessionRecord> = []

/** `own` with home's beside it, as home last gave them. */
export function useWithHome(own: ReadonlyArray<SessionRecord>): StudySessions {
  const held = useSyncExternalStore(subscribeHomeSessions, homeSessionsCopy)
  // What this phone sent is known only once its pairing is read, which can
  // come after the list and leave the copy as it was.
  const now = usePairing()
  const paired = now.kind === "paired" ? now.id : null
  return useMemo(
    () =>
      studySessionsUnder(
        own,
        held,
        now.kind === "paired"
          ? { kind: "paired", id: paired ?? "" }
          : { kind: now.kind }
      ),
    [own, held, now.kind, paired]
  )
}

/** The session `id` as home last gave it, beside this phone's own, on its page. */
export function useSessionAtHome(id: string): SessionRecord | null {
  const { data: own } = useSessions()
  // As the list has it, so one let go here opens nothing at its old address,
  // and one that left opens under the id this phone gave it.
  const { sessions } = useWithHome(own ?? NONE)
  return sessions.find((session) => session.id === id) ?? null
}

/** Asks home for its sessions as the screen opens, as the app comes back to the front, and when home tells of another phone's write of one. */
export function useHomeRead(): void {
  useEffect(() => whileWatched("practiceSessions", refreshHomeSessions), [])
}
