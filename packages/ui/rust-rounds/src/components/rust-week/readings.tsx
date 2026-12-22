import type { JSX } from "react"
import { Ticked } from "@rust-rounds/components/rust-week/ticked"
import type { Reading, ReadingPlace } from "@rust-rounds/lib/formats/reading"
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

/**
 * What to read for one place in a ticket (RR39, #4153): each reading a card
 * that opens its chapter on the owner's Drive, with a link to the same part
 * of the source under it; or that opens the source, for one with no chapter.
 * Nothing where the ticket points at none.
 */
export const Readings = ({
  ticket,
  at,
}: {
  ticket: Ticket
  at: ReadingPlace
}): JSX.Element | null => {
  const readings = (ticket.readings ?? []).filter((each) => isFor(each.for, at))
  if (readings.length === 0) return null
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h4 className="text-sm font-semibold">{READING.head}</h4>
      <ul className="flex flex-col gap-3">
        {readings.map((reading) => (
          <li key={`${reading.what} ${reading.url}`}>
            <ReadingCard reading={reading} />
          </li>
        ))}
      </ul>
    </section>
  )
}

const ReadingCard = ({ reading }: { reading: Reading }): JSX.Element => {
  const { name } = READING_SOURCES[reading.source]
  return (
    <>
      <CardLink asChild>
        <a
          href={reading.chapter ?? reading.url}
          target="_blank"
          rel="noreferrer"
        >
          <CardLinkBody>
            <span className="font-semibold [overflow-wrap:anywhere]">
              <Ticked text={reading.what} />
            </span>
            <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
              <Ticked
                text={READING.where(name, reading.part, reading.minutes)}
              />
            </span>
            <span className="text-sm [overflow-wrap:anywhere]">
              <Ticked text={reading.why} />
            </span>
          </CardLinkBody>
        </a>
      </CardLink>
      {reading.chapter !== undefined && (
        <a
          href={reading.url}
          target="_blank"
          rel="noreferrer"
          aria-label={READING.sourceOf(reading.what.replaceAll("`", ""), name)}
          className="text-muted-foreground inline-flex min-h-11 items-center px-3 text-sm underline underline-offset-4"
        >
          {READING.source}
        </a>
      )}
    </>
  )
}
