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
import { pageVisit } from "@some-ui/engagement"
import { Button } from "@some-ui/shared"

import type { OfferRead } from "@/lib/clock/offer"
import { createOfferSlot, watchSlot } from "@/lib/clock/offer-slot"
import { OFFER_WORDS as W } from "@/lib/clock/offer-words"
import type { Minute, PracticeId } from "@/lib/clock/types"

export const PracticeOffer = ({
  read,
  now,
  onOpen,
  onSetAside,
}: {
  read: OfferRead
  now: Minute
  /** Open was tapped: go to the practice, where it is practised. */
  onOpen: (practice: PracticeId) => void
  /** Not now was tapped: what it did, for the screen's Notice. */
  onSetAside: (line: string) => void
}): JSX.Element => {
  // A visit of the slot's own (ENGAGE, `pageVisit`): it ends as Now closes
  // or the app goes to the back.
  const [visit] = useState(() => pageVisit(document))
  const [slot] = useState(() => createOfferSlot(visit))
  useEffect(() => watchSlot(slot, visit, document), [slot, visit])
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
            {W.why(read.offer, now)} {W.optional}
          </p>
          <div className="flex gap-2">
            <Button
              className="h-11 min-w-0 flex-1"
              onClick={() => {
                slot.open(read.offer)
                onOpen(read.offer.practice)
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
