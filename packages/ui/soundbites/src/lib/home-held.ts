/**
 * How to hear a recording whose audio left this phone, as the home link last
 * said (www's `lib/soundbite-keeping`), for Studio's takes: until it does,
 * nothing is known of home (PO1).
 */
let revision = 0
const listeners = new Set<() => void>()

/** Tells every reader the link said again. */
function said(): void {
  revision += 1
  for (const listener of listeners) listener()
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

/** A recording's audio from home; none until the home link says how. */
let fromHome: (id: string) => Promise<Blob | null> = () => Promise.resolve(null)
let noSound: (id: string) => boolean = () => false
let lacks: (id: string) => boolean = () => false

/**
 * The home link says how to hear a recording whose audio left this phone, and
 * whether home answered, when last asked, that it has no sound for one; and,
 * for what Studio's row says of a take (OHS1), whether it has answered so and not given it since.
 */
export function soundbiteAudioFrom(
  next: (id: string) => Promise<Blob | null>,
  none: (id: string) => boolean = () => false,
  lacked: (id: string) => boolean = () => false
): void {
  fromHome = next
  noSound = none
  lacks = lacked
  said()
}

/** Whether home answered, when last asked, that it has no sound for `id`. */
export const homeHasNone = (id: string): boolean => noSound(id)

/** Whether home answered it has no sound for take `id`, as Studio says it (OHS1). */
export const homeLacks = (id: string): boolean => lacks(id)

/** Recording `id`'s audio from home; null when home doesn't give it. */
export const audioFromHome = (id: string): Promise<Blob | null> => fromHome(id)
