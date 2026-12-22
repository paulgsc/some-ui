/**
 * A week's published readings (RR40, #4156), asked of `paulgsc/testing`,
 * where the Monday routine puts them: one public `GET`, carrying no account,
 * as Studio's clips are read (`lib/studio-clips`). Home isn't asked and
 * keeps no copy. The host serves JSON as text, so it is read as JSON
 * whatever its type says.
 *
 * `followReadings` downloads the open week's on its own (C2754), so they
 * read away from home without having been opened first. It is no part of the
 * exchange with home: it only hears that a week was kept.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { apiClient } from "@some-ui/fetch-kit"
import type { AskReadings, WeeksStore } from "@some-ui/rust-rounds"
import { currentWeek, readingsPath, takeReadings } from "@some-ui/rust-rounds"
import { TESTING_DATA } from "@some-ui/video-render"
import { onPageVisibility } from "@some-ui/voice-capture"

import { PUBLIC_READ } from "@/lib/file-host-config"
import { phoneWeeks } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

/** Every failure is the same to the reader: the readings aren't here yet. */
export const askReadings: AskReadings = async (week) => {
  try {
    const body = await apiClient.get<unknown>(
      new URL(`${TESTING_DATA}/${readingsPath(week)}`),
      { ...PUBLIC_READ, responseAs: "json" }
    )
    return { kind: "file", body }
  } catch {
    return { kind: "missed" }
  }
}

/**
 * Asks for what this phone lacks of the open week's readings as the app
 * opens, each time it comes back in view, and as a week is kept; asks
 * nothing when it lacks none. One that is missed is asked again at the next
 * of those. For the page's life, from `main.tsx`; returns the stop.
 */
export function followReadings(
  weeks: WeeksStore = phoneWeeks(),
  storage: KeyedStorage | null = browserLocalStorage,
  ask: AskReadings = askReadings
): () => void {
  // One ask at a time: an exchange keeps several weeks in a row. Weeks kept
  // and returns to view meanwhile make one more look, when it ends.
  let asking = false
  let again = false
  const take = (): void => {
    again = asking
    if (asking) return
    const open = currentWeek(weeks.held().weeks, Date.now())
    if (open === null) return
    asking = true
    void takeReadings(storage, open.week, ask).finally(() => {
      asking = false
      if (again) take()
    })
  }
  const unheard = weeks.subscribe(take)
  const unseen = onPageVisibility((hidden) => {
    if (!hidden) take()
  })
  return () => {
    again = false
    unheard()
    unseen()
  }
}
