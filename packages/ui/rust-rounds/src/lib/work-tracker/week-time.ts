/**
 * A week's tracked time, as its brief draws it (RR26, C677): a bar per
 * ticket, split by the step each span was started from, and the week's
 * total. Pure over this phone's record (`./record`) and the week's spans and
 * desk work as home last said (`./home`, `./desk`).
 *
 * - **Each span once.** A span is known by its id: one home holds and this
 *   phone kept is the same span. Home's close stands where both have one,
 *   since home keeps one close a span.
 * - **Counted is what the owner said.** An answered span counts its
 *   `countedSeconds`; one still open or unanswered counts nothing yet.
 * - **A span home refused for good** (it started before another closed)
 *   is kept on this phone and counted apart (`refused`), never in the
 *   total, which would count that time twice.
 * - **Time naming several points counts once** (C679): a span counts once in
 *   its ticket and the week, whatever points it names.
 *
 * **WKT1 (promise): an answered span counts, whichever device started it (#4344).**
 * - _Claim:_ `weekTime` counts once each answered span of the week that this
 *   phone's record or home's read of the week names, by home's close where it
 *   was read, else by this phone's own unless home refused it. The week of a
 *   span another device started, answered here, is read back in the run in
 *   which home takes the answer, or, where that read wasn't answered, in a
 *   later one: the answer goes again until it is (`./home`).
 * - _Family:_ where it was started (here, another device) × where it was
 *   answered (here, another device, both, not yet) × what home was last read
 *   to hold of it (nothing, the start, the close) × what home refused (nothing,
 *   the start, the close) × what each answer counted (none of it, some) × its
 *   week (this one, another).
 * - _Proof:_ `__tests__/week-time.test.ts`, over every one of them, an answer
 *   on another device being home's close once read and "not yet" until then;
 *   `__tests__/home.test.ts` for the week read back, and www's
 *   `lib/home-link/__tests__/rust-spans.test.ts` for a read not answered.
 * - _Tolerance:_ a span another device started isn't counted until home is
 *   read for its week, nor once the phone no longer has that read. A week no
 *   longer open is read for that only as home takes this phone's answer: not
 *   when another device's answer stands instead.
 *
 * **WKT2 (promise): no moment of a week counts twice, the desk's included (#4660).**
 * - _Claim:_ in `weekTime`, a stretch the desk measured counts its time under
 *   its ticket's academy, a moment two stretches share once, and an answered
 *   span counts what the owner said less the time the desk measured while it
 *   ran, never below nothing. The tickets add up to the week. An exercise's
 *   own line says its own time, so two worked at once each say all of it.
 * - _Family:_ how the desk's stretches lie to one another and to each span
 *   (apart, touching, across an end, inside, around) × how many of each × how
 *   much of the span the answer counted (none, part, all) × the tickets they
 *   name × the week they name (this one, another).
 * - _Proof:_ `__tests__/week-time.test.ts`, over generated weeks, against a
 *   count of the seconds one by one.
 * - _Tolerance:_ an answer of part of a span doesn't say which part, so the
 *   desk's time in it is taken off all the same and the week may read short,
 *   never long, as does each step's part of a second. The two are laid over each other by each device's own clock.
 */
import type { WorkStep } from "@rust-rounds/lib/work-tracker"
import type { Piece } from "@rust-rounds/lib/work-tracker/desk"
import { overlap, piecesOf } from "@rust-rounds/lib/work-tracker/desk"
import type { SpanStart } from "@rust-rounds/lib/work-tracker/record"
import type { WeekSpansKnown } from "@rust-rounds/lib/work-tracker/runtime"

export const WORK_STEPS: ReadonlyArray<WorkStep> = ["read", "academy", "voice"]

type TicketTime = {
  readonly ticket: string
  /** Counted seconds by the step each span was started from. */
  readonly byStep: Readonly<Record<WorkStep, number>>
  readonly seconds: number
}

export type WeekTime = {
  /** Every ticket of the week, in its order, then any other a span named. */
  readonly tickets: ReadonlyArray<TicketTime>
  readonly seconds: number
  /** Spans answered and counted, and the desk's stretches. */
  readonly spans: number
  /** Of those, the stretches the desk measured. */
  readonly stretches: number
  /** Spans home refused for good, kept on this phone only. */
  readonly refused: number
}

type Counted = {
  readonly ticket: string
  readonly step: WorkStep
  readonly seconds: number | null
  /** From its start to its close. */
  readonly ran: Piece
}

const pieceOf = (from: string, until: string): Piece => ({
  from: Date.parse(from),
  until: Date.parse(until),
})

/** Each span of the week once, with what it counts. */
function weekSpans(
  week: string,
  { phone, home, refused }: WeekSpansKnown
): Map<string, Counted> {
  const spans = new Map<string, Counted>()
  const starts = new Map(
    phone
      .filter((each): each is SpanStart => each.kind === "start")
      .map((start) => [start.id, start])
  )
  for (const start of starts.values()) {
    if (start.week !== week) continue
    spans.set(start.id, {
      ticket: start.ticket,
      step: start.step,
      seconds: null,
      ran: pieceOf(start.at, start.at),
    })
  }
  for (const span of home) {
    if (span.week !== week) continue
    spans.set(span.id, {
      ticket: span.ticket,
      step: span.step,
      seconds: span.closed?.countedSeconds ?? null,
      ran: pieceOf(span.startedAt, span.closed?.at ?? span.startedAt),
    })
  }
  // Last, so one of a span another device started finds it (WKT1).
  for (const close of phone) {
    // A close home refused (another device answered first) counts nothing.
    if (close.kind !== "close" || refused(`${close.id}/close`)) continue
    const span = spans.get(close.id)
    // The first, as home keeps it, though the tracker keeps one a span.
    if (span !== undefined && span.seconds === null) {
      const ran = { from: span.ran.from, until: Date.parse(close.at) }
      spans.set(close.id, { ...span, seconds: close.countedSeconds, ran })
    }
  }
  return spans
}

const NO_STEPS: Record<WorkStep, number> = { read: 0, academy: 0, voice: 0 }

export function weekTime(
  week: {
    readonly id: string
    readonly tickets: ReadonlyArray<{ readonly id: string }>
  },
  known: WeekSpansKnown
): WeekTime {
  // Milliseconds until the end: each step's whole seconds are what is shown.
  const byTicket = new Map<string, Record<WorkStep, number>>(
    week.tickets.map(({ id }) => [id, { ...NO_STEPS }])
  )
  let spans = 0
  let refusedSpans = 0
  const count = (ticket: string, step: WorkStep, ms: number): void => {
    const steps = byTicket.get(ticket) ?? { ...NO_STEPS }
    steps[step] += Math.max(0, ms)
    byTicket.set(ticket, steps)
    spans += 1
  }
  const pieces = piecesOf(known.desk.filter((each) => each.week === week.id))
  for (const { of, piece } of pieces) {
    count(of.ticket, "academy", piece.until - piece.from)
  }
  const atDesk = pieces.map(({ piece }) => piece)
  for (const [id, span] of weekSpans(week.id, known)) {
    if (known.refused(`${id}/start`)) {
      refusedSpans += 1
      continue
    }
    if (span.seconds === null) continue
    const twice = overlap(span.ran, atDesk)
    count(span.ticket, span.step, span.seconds * 1000 - twice)
  }
  const tickets = [...byTicket].map(([ticket, ms]) => {
    const byStep = {
      read: Math.floor(ms.read / 1000),
      academy: Math.floor(ms.academy / 1000),
      voice: Math.floor(ms.voice / 1000),
    }
    const seconds = byStep.read + byStep.academy + byStep.voice
    return { ticket, byStep, seconds }
  })
  return {
    tickets,
    seconds: tickets.reduce((sum, { seconds }) => sum + seconds, 0),
    spans,
    stretches: pieces.length,
    refused: refusedSpans,
  }
}
