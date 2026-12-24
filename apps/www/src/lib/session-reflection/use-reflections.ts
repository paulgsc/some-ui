import { useEffect, useSyncExternalStore } from "react"

import type { ReflectionsSnapshot } from "."
import { reflections } from "."

/** The reflections and shared marks; re-renders when any changes. */
export function useReflections(): ReflectionsSnapshot {
  return useSyncExternalStore(
    reflections.subscribe,
    reflections.getSnapshot,
    reflections.getSnapshot
  )
}

/**
 * Asks home for the written reflections it holds while the screen that calls
 * this is open (`reflections.watchHome`): once a screen, never once a row.
 */
export function useReflectionsFromHome(): void {
  useEffect(() => reflections.watchHome(), [])
}
