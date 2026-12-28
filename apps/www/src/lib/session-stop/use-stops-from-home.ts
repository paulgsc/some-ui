import { useEffect, useSyncExternalStore } from "react"

import { stopsFromHome } from "."

/**
 * Asks home for the other phones' stops while the screen that calls this is
 * open, and draws it again as they land (`cutShortStop` reads them).
 */
export function useStopsFromHome(): void {
  useEffect(() => stopsFromHome.watch(), [])
  useSyncExternalStore(
    stopsFromHome.subscribe,
    stopsFromHome.held,
    stopsFromHome.held
  )
}
