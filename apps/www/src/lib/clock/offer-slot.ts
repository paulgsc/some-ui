/**
 * Now's practice slot as the engagement vocabulary sees it (#3933, RD3a;
 * C2350): the offer is the CLOCK pipeline's `practice-offer` affordance on a
 * visit of its own (`@some-ui/engagement`'s `createVisit`), so being shown,
 * opened and let go are the visit's own events, never a second record.
 *
 * - **Shown is `offered`**, once the offer is on screen: a visit holds what
 *   it shows while the app is at the back, so an offer that comes and goes
 *   unseen sends nothing ("Do not call an unseen offer ignored").
 * - **Open is `taken`**; it opens the practice, and nothing more.
 * - **Not now is `passed-over` / `put-away`**, and the offer stays set aside
 *   while the app runs (`setAside`). Nothing said or recorded changes.
 * - **Withdrawn is `passed-over` / `offer-changed`**: the app took it back,
 *   its window gone or moved. An offer already taken or put away sends
 *   nothing more.
 * - Leaving the screen or the app ends the visit as every visit ends
 *   (`watchVisit`: `moved-on`, `left-the-app`).
 *
 * The set aside offers are this runtime's one state: kept for as long as the
 * app runs, and kept nowhere else.
 */
import { createListeners } from "@some-ui/core-utils"
import type { Offer, Visit } from "@some-ui/engagement"

import type { PracticeOffer } from "@/lib/clock/offer"

/** The affordance the offer is, in the CLOCK pipeline. */
const PRACTICE_OFFER = {
  pipeline: "clock",
  affordance: "practice-offer",
  surface: "apk",
} as const

/** The part of Now's visit the slot is. */
const SHELF = "practice"

const listeners = createListeners()
let aside: ReadonlySet<string> = new Set()

/** The offers the owner said Not now to, while the app runs. */
export const setAside = (): ReadonlySet<string> => aside

export const subscribeSetAside = (listener: () => void): (() => void) =>
  listeners.add(listener)

const asOffer = (offer: PracticeOffer): Offer => ({
  ...PRACTICE_OFFER,
  key: offer.id,
})

/** The slot over one visit: what it shows, and what the owner does with it. */
export type OfferSlot = {
  /** What the slot shows now: an offer, or none. A different one withdraws the last. */
  readonly showing: (offer: PracticeOffer | null) => void
  /** Open: the offer is taken. */
  readonly open: (offer: PracticeOffer) => void
  /** Not now: the offer is put away and set aside. */
  readonly notNow: (offer: PracticeOffer) => void
}

export function createOfferSlot(visit: Visit): OfferSlot {
  let shown: string | null = null
  return {
    showing: (offer): void => {
      const id = offer?.id ?? null
      if (shown !== null && id !== shown) {
        visit.show(SHELF, null)
        visit.end("offer-changed")
      }
      shown = id
      // Shown again on every draw: a visit offers an offer once, and a new
      // visit (the app back at the front, a remount) offers it again.
      if (offer !== null) visit.show(SHELF, [asOffer(offer)])
    },
    open: (offer): void => visit.take(asOffer(offer)),
    notNow: (offer): void => {
      visit.show(SHELF, null)
      visit.end("put-away")
      shown = null
      aside = new Set([...aside, offer.id])
      listeners.notify()
    },
  }
}
