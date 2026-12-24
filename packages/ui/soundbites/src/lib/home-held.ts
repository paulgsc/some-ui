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

/** A soundbite's audio from home; none until the home link says how. */
let fromHome: (id: string) => Promise<Blob | null> = () => Promise.resolve(null)
let noSound: (id: string) => boolean = () => false
let lacks: (id: string) => boolean = () => false

/**
 * The home link says how to hear a soundbite whose audio left this phone, and
 * whether home answered, when last asked, that it has no sound for one; and,
 * for what a row says (OHS1), whether it has answered so and not given it since.
 */
export function soundbiteAudioFrom(
  next: (id: string) => Promise<Blob | null>,
  none: (id: string) => boolean = () => false,
  lacked: (id: string) => boolean = () => false
): void {
  fromHome = next
  noSound = none
  lacks = lacked
}

/** Whether home answered, when last asked, that it has no sound for `id`. */
export const homeHasNone = (id: string): boolean => noSound(id)

/** Whether home answered it has no sound for `id`, as a row says it (OHS1). */
export const homeLacks = (id: string): boolean => lacks(id)

/** Soundbite `id`'s audio from home; null when home doesn't give it. */
export const audioFromHome = (id: string): Promise<Blob | null> => fromHome(id)
