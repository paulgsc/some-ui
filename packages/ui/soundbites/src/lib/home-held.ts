/**
 * What the home link last said of the soundbites, as two answers. The page
 * hands both to www's home link (`apps/www/src/lib/soundbite-keeping`),
 * which calls them whenever what they say changes; until it does, neither is
 * known (PO1).
 *
 * - `soundbitesKeptWhere`: where each one's recording is, which is what its
 *   row says (SBP1), as every other list of recordings hears it.
 * - `soundbitesAtHome`: which of them home holds whole, recording and record
 *   both (HF5, #2180). Only those may leave to make room for a new one
 *   (`./policy`'s `nextReplaced`).
 */
import type { HomeHolds, TakeKept } from "@some-ui/voice-capture"

/** Whether home holds a soundbite, as one reading of what home holds. */
type AtHome = (id: string) => HomeHolds

let atHome: () => AtHome = () => () => "unread"
let revision = 0
const listeners = new Set<() => void>()

let keptWhere: (id: string) => TakeKept = () => ({ place: "unknown" })

/** Tells every reader the link said again. */
function said(): void {
  revision += 1
  for (const listener of listeners) listener()
}

/** The home link says where each soundbite's recording is (SBP1). */
export function soundbitesKeptWhere(next: (id: string) => TakeKept): void {
  keptWhere = next
  said()
}

/** Where soundbite `id`'s recording is, as the home link last said. */
export const whereKept = (id: string): TakeKept => keptWhere(id)

/**
 * The home link says how to read what home holds now: `next` is asked once
 * per look at the soundbites (`atHomeNow`), for a reading of what home
 * holds then.
 */
export function soundbitesAtHome(next: () => AtHome): void {
  atHome = next
  said()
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
}

/** Whether home answered, when last asked, that it has no sound for `id`. */
export const homeHasNone = (id: string): boolean => noSound(id)

/** Whether home answered it has no sound for take `id`, as Studio says it (OHS1). */
export const homeLacks = (id: string): boolean => lacks(id)

/** Soundbite `id`'s audio from home; null when home doesn't give it. */
export const audioFromHome = (id: string): Promise<Blob | null> => fromHome(id)
