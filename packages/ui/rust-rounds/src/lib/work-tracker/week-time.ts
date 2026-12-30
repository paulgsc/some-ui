/**
 * A week's tracked time, as its brief draws it (RR26, C677): a bar per
 * ticket, split by the step each span was started from, and the week's
 * total. Pure over this phone's record (`./record`) and the week's spans as
 * home last said (`./home`).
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
 */
import type { WorkStep } from "@rust-rounds/lib/work-tracker"
import type { HomeSpan } from "@rust-rounds/lib/work-tracker/home"
import type { SpanEvent, SpanStart } from "@rust-rounds/lib/work-tracker/record"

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
  /** Spans answered and counted. */
  readonly spans: number
  /** Spans home refused for good, kept on this phone only. */
  readonly refused: number
}

type Counted = {
  readonly ticket: string
  readonly step: WorkStep
  readonly seconds: number | null
}

/** Each span of the week once, with what it counts. */
function weekSpans(
  week: string,
  phone: ReadonlyArray<SpanEvent>,
  home: ReadonlyArray<HomeSpan>,
  refused: (key: string) => boolean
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
    })
  }
  for (const span of home) {
    if (span.week !== week) continue
    spans.set(span.id, {
      ticket: span.ticket,
      step: span.step,
      seconds: span.closed?.countedSeconds ?? null,
    })
  }
  // Last, so one of a span another device started finds it (WKT1).
  for (const close of phone) {
    // A close home refused (another device answered first) counts nothing.
    if (close.kind !== "close" || refused(`${close.id}/close`)) continue
    const span = spans.get(close.id)
    // The first, as home keeps it, though the tracker keeps one a span.
    if (span !== undefined && span.seconds === null) {
      spans.set(close.id, { ...span, seconds: close.countedSeconds })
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
  phone: ReadonlyArray<SpanEvent>,
  home: ReadonlyArray<HomeSpan>,
  refused: (key: string) => boolean
): WeekTime {
  const byTicket = new Map<string, Record<WorkStep, number>>(
    week.tickets.map(({ id }) => [id, { ...NO_STEPS }])
  )
  let seconds = 0
  let spans = 0
  let refusedSpans = 0
  for (const [id, span] of weekSpans(week.id, phone, home, refused)) {
    if (refused(`${id}/start`)) {
      refusedSpans += 1
      continue
    }
    if (span.seconds === null) continue
    const steps = byTicket.get(span.ticket) ?? { ...NO_STEPS }
    steps[span.step] += span.seconds
    byTicket.set(span.ticket, steps)
    seconds += span.seconds
    spans += 1
  }
  return {
    tickets: [...byTicket].map(([ticket, byStep]) => ({
      ticket,
      byStep,
      seconds: byStep.read + byStep.academy + byStep.voice,
    })),
    seconds,
    spans,
    refused: refusedSpans,
  }
}
