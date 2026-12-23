import type { JSX } from "react"
import { Ticked } from "@rust-rounds/components/rust-week/ticked"
import type { ReadingPlace } from "@rust-rounds/lib/formats/reading"
import { READING_SOURCES } from "@rust-rounds/lib/formats/reading"
import type { Ticket } from "@rust-rounds/lib/formats/week"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { CardLink, CardLinkBody } from "@some-ui/shared"

const READING = WEEK_WORDS.flow.readings

const isFor = (place: ReadingPlace, at: ReadingPlace): boolean =>
  place.kind === "fork"
    ? at.kind === "fork" && at.fork === place.fork
    : place.kind === "academy"
      ? at.kind === "academy" && at.item === place.item
      : at.kind === "ticket"

/** The id of the card that opens reading `n` of `ticket`, so closing it comes back there. */
export const cardOf = (ticket: string, n: number): string =>
  `reading-${ticket}-${n}`

/**
 * What to read for one place in a ticket (RR39, #4153): each reading a card
 * that opens it in the app (`./reading-page`). Nothing where the ticket
 * points at none.
 */
export const Readings = ({
  ticket,
  at,
  onOpen,
  says,
}: {
  ticket: Ticket
  at: ReadingPlace
  /** Opens reading `n` of the ticket, from 1. */
  onOpen: (n: number) => void
  /** What reading `n`'s card says of a reply to what was said on it (RR40). */
  says: (n: number) => string | null
}): JSX.Element | null => {
  const here = (ticket.readings ?? []).flatMap((reading, i) =>
    isFor(reading.for, at) ? [{ reading, n: i + 1 }] : []
  )
  if (here.length === 0) return null
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h4 className="text-sm font-semibold">{READING.head}</h4>
      <ul className="flex flex-col gap-2">
        {here.map(({ reading, n }) => (
          <li key={n} id={cardOf(ticket.id, n)}>
            <CardLink asChild>
              <button type="button" onClick={() => onOpen(n)}>
                <CardLinkBody>
                  <span className="font-semibold [overflow-wrap:anywhere]">
                    <Ticked text={reading.what} />
                  </span>
                  <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                    <Ticked
                      text={READING.where(
                        READING_SOURCES[reading.source].name,
                        reading.part,
                        reading.minutes
                      )}
                    />
                  </span>
                  <span className="text-sm [overflow-wrap:anywhere]">
                    <Ticked text={reading.why} />
                  </span>
                  {says(n) !== null && (
                    <span className="text-sm font-semibold">{says(n)}</span>
                  )}
                </CardLinkBody>
              </button>
            </CardLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
