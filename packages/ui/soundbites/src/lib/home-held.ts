/**
 * What home holds of the soundbites, read back, as the home link last said
 * (HF5, #2180): each one whose audio and record both reached home. The page
 * hands `soundbitesAtHome` to www's home link
 * (`apps/www/src/lib/soundbite-keeping`), which calls it whenever that
 * changes. Only those may make room for a new soundbite (`./policy`'s
 * `nextReplaced`). Until the link says so,
 * it isn't known (PO1), and none leaves.
 */
import type { HomeHolds } from "@some-ui/voice-capture"

/** Whether home holds a soundbite, as one reading of what home holds. */
type AtHome = (id: string) => HomeHolds

let atHome: () => AtHome = () => () => "unread"
let revision = 0
const listeners = new Set<() => void>()

/**
 * The home link says how to read what home holds now: `next` is asked once
 * per look at the soundbites (`atHomeNow`), for a reading of what home
 * holds then.
 */
export function soundbitesAtHome(next: () => AtHome): void {
  atHome = next
  revision += 1
  for (const listener of listeners) listener()
}

/** One reading of what home holds, for one look at the soundbites. */
export const atHomeNow = (): AtHome => atHome()

/** The same, for what may leave the phone: only one known held. */
export const homeHoldsNow = (): ((id: string) => boolean) => {
  const now = atHome()
  return (id) => now(id) === "held"
}

/** For `useSyncExternalStore`: moves each time the link says again. */
export const homeHeld = {
  getSnapshot: (): number => revision,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return (): void => {
      listeners.delete(listener)
    }
  },
}
