/**
 * When this phone last showed the gap deck, and so when it may come next
 * (#3845): per device, as a convenience of this phone, never a record of the
 * owner's. Kept as an instant, so a phone carried across zones still waits
 * the same time. Its one job is that moment; what the deck asks is
 * `deck.ts`'s, and when it is due `deck-timing.ts`'s.
 */
import {
  createListeners,
  localStorageOrNull,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"

import { nextDeck } from "@/lib/clock/deck-timing"
import type { ClockPolicy } from "@/lib/clock/policy"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

const CLOCK_DECK_KEY = "some-ui:clock-deck-next"

const read = readJson((v) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null
)
const listeners = createListeners()
/** The next moment as kept, and as a minute on this phone's clock. */
let kept: { instant: string | null; minute: Minute | null } | null = null

const keptNext = (): { instant: string | null; minute: Minute | null } => {
  if (kept === null) {
    const instant = openKept<string | null>(
      localStorageOrNull(),
      CLOCK_DECK_KEY,
      read,
      null
    ).value
    kept = {
      instant,
      minute: instant === null ? null : minuteOf(new Date(instant)),
    }
  }
  return kept
}

export const subscribeDeckNext = listeners.add

/** When the deck may come next, or null when this phone never showed it. */
export const deckNext = (): Minute | null => keptNext().minute

/**
 * The deck was shown and put away at `now`: it comes back at a random moment
 * after the policy's apart. Kept in memory even when the phone won't store
 * it, so this session still waits.
 */
export function deckShown(
  now: Minute,
  policy: ClockPolicy,
  draw: number = Math.random()
): void {
  const minute = nextDeck(now, draw, policy)
  const instant = instantOf(minute).toISOString()
  writeKept(localStorageOrNull(), CLOCK_DECK_KEY, instant, read)
  kept = { instant, minute }
  listeners.notify()
}
