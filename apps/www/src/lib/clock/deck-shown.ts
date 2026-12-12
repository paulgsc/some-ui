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

import { nextDeck, settledOnOpen } from "@/lib/clock/deck-timing"
import type { ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

const CLOCK_DECK_KEY = "some-ui:clock-deck-next"

const read = readJson((v) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null
)
const listeners = createListeners()
/** The next moment as kept: an instant, read once and then kept in memory. */
let kept: { instant: string | null } | null = null

const keptNext = (): { instant: string | null } => {
  kept ??= {
    instant: openKept<string | null>(
      localStorageOrNull(),
      CLOCK_DECK_KEY,
      read,
      null
    ).value,
  }
  return kept
}

export const subscribeDeckNext = listeners.add

/** When the deck may come next on this phone's clock as it reads now, or null when this phone never showed it. */
export const deckNext = (): Minute | null => {
  const { instant } = keptNext()
  return instant === null ? null : minuteOf(new Date(instant))
}

/** Keeps `minute` as the deck's next moment, and tells its readers. */
function keepNext(minute: Minute): void {
  const instant = instantOf(minute).toISOString()
  writeKept(localStorageOrNull(), CLOCK_DECK_KEY, instant, read)
  kept = { instant }
  listeners.notify()
}

/**
 * Clock opened at `now`: a deck due by then waits the policy's settle, so it
 * never comes up on arrival (C2204). Called before the face paints.
 */
export function deckOpened(
  now: Minute = minuteOf(new Date()),
  policy: ClockPolicy = CLOCK_POLICY
): void {
  const next = deckNext()
  const settled = settledOnOpen(next, now, policy)
  if (settled !== null && settled !== next) keepNext(settled)
}

/**
 * Settles the deck when the app comes back into view (C2204), as it does
 * when Clock opens: a moment that came while the app was away waits for the
 * face too. One that came before it went away is left as it is, so a deck
 * already up when the owner left is still up, where they left it. Its
 * returned function stops it; Clock's face calls it once mounted and stops
 * it on leaving.
 */
export function watchDeckReturns(): () => void {
  let hiddenAt: Minute | null = null
  const onChange = (): void => {
    const now = minuteOf(new Date())
    if (document.visibilityState === "hidden") {
      hiddenAt = now
      return
    }
    const next = deckNext()
    if (hiddenAt !== null && next !== null && next > hiddenAt) deckOpened(now)
    hiddenAt = null
  }
  document.addEventListener("visibilitychange", onChange)
  return () => document.removeEventListener("visibilitychange", onChange)
}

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
  keepNext(nextDeck(now, draw, policy))
}
