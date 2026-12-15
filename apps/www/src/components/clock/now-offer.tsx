/**
 * Now's practice slot (#3933, RD3a): the practice that fits now, with Open
 * and Not now, or one line saying why nothing does. Opening it opens the
 * practice and nothing more; the practice records whatever is practised
 * (`lib/clock/offer`). Shown, opened and let go are the offer's visit
 * (`lib/clock/offer-slot`), which this component holds for as long as it is
 * on screen. Always drawn, at the foot of Now, so an offer coming or going
 * moves nothing above it.
 */
import type { JSX } from "react"
import { useEffect, useState } from "react"
import { Button } from "@some-ui/shared"

import type { ModeTree } from "@/lib/clock/modes"
import type {
  OfferRead,
  PracticeOffer as PracticeOfferRead,
} from "@/lib/clock/offer"
import { createOfferSlot, watchSlot } from "@/lib/clock/offer-slot"
import { OFFER_WORDS as W } from "@/lib/clock/offer-words"
import type { Minute } from "@/lib/clock/types"

export const PracticeOffer = ({
  modes,
  read,
  now,
  onOpen,
  onSetAside,
}: {
  modes: ModeTree
  read: OfferRead
  now: Minute
  /** Open was tapped: go to the practice, where it is practised. */
  onOpen: (offer: PracticeOfferRead) => void
  /** Not now was tapped: what it did, for the screen's Notice. */
  onSetAside: (line: string) => void
}): JSX.Element => {
  // A visit of the slot's own (ENGAGE): away from the start when the page
  // is hidden, and ended as Now closes or the app goes to the back.
  const [slot] = useState(() =>
    createOfferSlot({ startsAway: document.visibilityState === "hidden" })
  )
  useEffect(() => watchSlot(slot, document), [slot])
  const offer = read.k === "offer" ? read.offer : null
  // On screen once painted; a different offer withdraws the last.
  useEffect(() => slot.showing(offer, now), [slot, offer, now])

  return (
    <section
      aria-label={W.heading}
      className="flex flex-col gap-2 rounded-2xl border px-4 py-3"
    >
      <span className="text-muted-foreground text-xs tracking-wide uppercase">
        {W.heading}
      </span>
      {read.k === "none" ? (
        <p className="text-muted-foreground text-sm">{W.none(read.why)}</p>
      ) : (
        <>
          <strong className="font-semibold">
            {W.practice(read.offer.practice)}
          </strong>
          <p className="text-muted-foreground text-sm">
            {W.why(read.offer, now, modes)} {W.optional}
          </p>
          <div className="flex gap-2">
            <Button
              className="h-11 min-w-0 flex-1"
              onClick={() => {
                slot.open(read.offer)
                onOpen(read.offer)
              }}
            >
              {W.open(read.offer.practice)}
            </Button>
            <Button
              variant="outline"
              className="h-11 min-w-0 flex-1"
              onClick={() => {
                slot.notNow(read.offer)
                onSetAside(W.setAside(read.offer.practice))
              }}
            >
              {W.notNow}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
