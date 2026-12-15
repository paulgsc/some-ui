/**
 * Now's practice slot as the engagement vocabulary sees it (#3933, RD3a;
 * C2350): the offer is the CLOCK pipeline's `practice-offer` affordance on a
 * visit of its own (`@some-ui/engagement`'s `createVisit`), so being shown,
 * opened and let go are the visit's own events, never a second record.
 *
 * - **Shown is `offered`**, once the offer is on screen: a visit holds what
 *   it shows while the app is at the back, so an offer that comes and goes
 *   unseen sends nothing ("Do not call an unseen offer ignored"). The first
 *   time it is, the offer is kept as made (`keepOffer`, RD3b), so how it did
 *   can be read after it has passed; the same `offered` that counts it shown
 *   keeps it, so nothing unseen is kept either.
 * - **Open is `taken`**; it opens the practice, and nothing more.
 * - **Not now is `passed-over` / `put-away`**, and the offer stays set aside
 *   while the app runs (`setAside`). Nothing said or recorded changes.
 * - **Withdrawn is `passed-over` / `offer-changed`**: the app took it back,
 *   its window gone or moved. An offer already taken or put away sends
 *   nothing more.
 * - Leaving the screen or the app ends the visit as every visit ends
 *   (`moved-on`, `left-the-app`). Coming back offers again only what is
 *   still on screen once Now has read the time again (`watchSlot`).
 *
 * The set aside offers are this runtime's one state: kept for as long as the
 * app runs, and kept nowhere else.
 */
import { createListeners } from "@some-ui/core-utils"
import type {
  EngagementEvent,
  Offer,
  VisitEnding,
  VisitPage,
} from "@some-ui/engagement"
import { createVisit, engage } from "@some-ui/engagement"

import { keepOffer } from "@/lib/clock/keeping"
import type { PracticeOffer } from "@/lib/clock/offer"
import { minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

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
  /**
   * What the slot shows now, drawn at Now's minute `drawn`: an offer, or
   * none. A different one withdraws the last.
   */
  readonly showing: (offer: PracticeOffer | null, drawn: Minute) => void
  /** Open: the offer is taken. */
  readonly open: (offer: PracticeOffer) => void
  /** Not now: the offer is put away and set aside. */
  readonly notNow: (offer: PracticeOffer) => void
}

/** This phone's minute, as Now's minute clock reads it when the app comes back. */
const minuteNow = (): Minute => minuteOf(new Date())

/** What the slot runs over: its visit's start, clock and sink, Now's minute, and where an offer is kept. */
export type SlotPorts = {
  /** The page is at the back as the slot begins: nothing is offered until it comes back. */
  readonly startsAway?: boolean
  readonly clock?: () => Date
  readonly send?: (event: EngagementEvent) => void
  readonly minute?: () => Minute
  readonly keep?: (offer: PracticeOffer) => void
}

export function createOfferSlot({
  startsAway = false,
  clock = (): Date => new Date(),
  send = engage,
  minute = minuteNow,
  keep = (offer): void => {
    keepOffer(offer)
  },
}: SlotPorts = {}): OfferSlot & {
  /** The app went to the back: the visit ends, and what is shown waits. */
  readonly away: () => void
  /**
   * The app came back. In the same minute nothing has moved, so what was
   * shown is offered again at once; a minute later Now draws afresh, and
   * only what that draw shows is offered (an offer that ran out while the
   * app was away was never seen, so it is never counted).
   */
  readonly back: () => void
  /** The slot's visit ends: Now closed. */
  readonly end: (ending: VisitEnding) => void
} {
  let offerShown: PracticeOffer | null = null
  // The slot's shelf holds one offer, so its visit's `offered` is the one
  // shown: kept as made, the first time.
  const visit = createVisit(
    clock,
    (event) => {
      send(event)
      if (event.kind === "offered" && offerShown !== null) keep(offerShown)
    },
    startsAway
  )
  let shown: string | null = null
  let drawnAt: Minute | null = null
  let waiting = false
  return {
    showing: (offer, drawn): void => {
      const id = offer?.id ?? null
      if (shown !== null && id !== shown) {
        visit.show(SHELF, null)
        visit.end("offer-changed")
      }
      shown = id
      offerShown = offer
      drawnAt = drawn
      // Shown again on every draw: a visit offers an offer once, and a new
      // visit (the app back at the front, a remount) offers it again.
      visit.show(SHELF, offer === null ? null : [asOffer(offer)])
      if (waiting) {
        waiting = false
        visit.appear()
      }
    },
    open: (offer): void => visit.take(asOffer(offer)),
    notNow: (offer): void => {
      visit.show(SHELF, null)
      visit.end("put-away")
      shown = null
      offerShown = null
      aside = new Set([...aside, offer.id])
      listeners.notify()
    },
    away: (): void => {
      waiting = false
      visit.leave()
    },
    back: (): void => {
      if (drawnAt === minute()) visit.appear()
      else waiting = true
    },
    end: (ending): void => visit.end(ending),
  }
}

/**
 * Holds the slot's visit to the page: away and back with the app, and ended
 * as Now closes. In place of `watchVisit`, whose coming back offers at once
 * what was last shown.
 */
export function watchSlot(
  slot: ReturnType<typeof createOfferSlot>,
  page: VisitPage
): () => void {
  const seen = (): void => {
    if (page.visibilityState === "hidden") slot.away()
    else slot.back()
  }
  page.addEventListener("visibilitychange", seen)
  return (): void => {
    page.removeEventListener("visibilitychange", seen)
    slot.end("moved-on")
  }
}
