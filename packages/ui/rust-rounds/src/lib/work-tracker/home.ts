/**
 * The tracker's exchange with home (RR26, paulgsc/some-ui#3250;
 * paulgsc/server#1008): each event of this phone's record (`./record`) that
 * home doesn't hold yet goes as `POST /rust-work-spans/start` or `/close`,
 * then each week asked for is read with `GET /rust-work-spans?week=`, the
 * work the owner's desk measured beside it (`./desk`).
 *
 * This is the one place home's answers about spans are read (LAYERS): every
 * answer becomes a `SpanSaid`, and nothing past this module reads a status.
 *
 * - **Held** once home's answer carries the event as it was sent: the same
 *   span, and for a start the same `at`, as text.
 * - **Refused for good** by a `409` with no open span in it: home holds
 *   another event under the span (another close of it), or the start is
 *   before the latest close home holds (`SPAN_OVERLAPS`). The same bytes
 *   sent again get the same answer, so they are never sent again. The
 *   event stays on this phone.
 * - **Again**, with the next run, for anything else: a start while another
 *   span is open (a `409` carrying it), a close of a start home doesn't
 *   hold yet (`404`), an `at` ahead of home's clock (`422`), a fault.
 * - **What is open** is told only once every event this phone kept is held
 *   or refused (the step's rule, `stepTracker`'s `homeSays`): until then, a
 *   start on its way would read as nothing open, and a close on its way as
 *   the span still open.
 */
import type { OpenSpan } from "@rust-rounds/lib/work-tracker"
import type { DeskStretch } from "@rust-rounds/lib/work-tracker/desk"
import { DeskListSchema } from "@rust-rounds/lib/work-tracker/desk"
import type {
  EventAtHome,
  SpanEvent,
} from "@rust-rounds/lib/work-tracker/record"
import {
  eventKey,
  spanOfStart,
  wireOf,
} from "@rust-rounds/lib/work-tracker/record"
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { isRecord, jsonOf, readAs, unexpectedAnswer } from "@some-ui/core-utils"
import { z } from "zod"

const SPANS_PATH = "/rust-work-spans"

const ClosedSchema = z.object({
  at: z.string(),
  stoppedBy: z.enum(["you", "itself"]),
  answer: z.enum(["all", "part", "none"]),
  countedSeconds: z.number().int().nonnegative(),
  keptAt: z.string(),
})

/** A span as home's answers carry it, and as a phone keeps one. */
export const HomeSpanSchema = z.object({
  id: z.string(),
  week: z.string(),
  ticket: z.string(),
  step: z.enum(["read", "academy", "voice"]),
  exercise: z.number().int().positive().nullable(),
  points: z.array(z.number().int().positive()),
  device: z.string(),
  startedAt: z.string(),
  keptAt: z.string(),
  closed: ClosedSchema.nullable(),
})

/** A span as home keeps it: its start, and its close once it has one. */
export type HomeSpan = z.infer<typeof HomeSpanSchema>

const WrittenSchema = z.object({
  change: z.enum(["added", "unchanged"]),
  span: HomeSpanSchema,
})

/** A week's work as home gives it, and as the phone keeps what it gave. */
export const HomeWorkSchema = z.object({
  week: z.string(),
  spans: z.array(HomeSpanSchema),
  desk: DeskListSchema,
})

/** What home holds of a week's work: the phones' spans and the desk's stretches. */
export type HomeWork = {
  readonly spans: ReadonlyArray<HomeSpan>
  readonly desk: ReadonlyArray<DeskStretch>
}

const WeekSpansSchema = HomeWorkSchema.extend({
  open: HomeSpanSchema.nullable(),
})

/** What home said of one event sent. */
export type SpanSaid = "held" | "refused" | "again"

/** The span a span home holds opened. */
const openOfHome = (span: HomeSpan): OpenSpan | null =>
  spanOfStart({ ...span, kind: "start", at: span.startedAt })

/** What home's answer to `event`, sent, says of it. */
export function spanSaid(
  event: SpanEvent,
  answer: { readonly status: number; readonly body: string }
): SpanSaid {
  if (answer.status === 200 || answer.status === 201) {
    const written = readAs(WrittenSchema, answer.body)
    if (written?.span.id !== event.id) return "again"
    if (event.kind === "start") {
      return written.span.startedAt === event.at ? "held" : "again"
    }
    return written.span.closed?.at === event.at ? "held" : "again"
  }
  if (answer.status === 409) {
    // A start while another span is open carries it: that one may close.
    const body = jsonOf(answer.body)
    return isRecord(body) && body["open"] !== undefined ? "again" : "refused"
  }
  return "again"
}

/** What home says of each event and week, filled in as it says it. */
export type SpansHeard = {
  readonly said: Record<string, SpanSaid>
  readonly weeks: Record<string, HomeWork>
}

export type SpansExchanged = {
  readonly exchanged: HomeExchanged
  /** What home said of each event sent, by `eventKey`. */
  readonly said: Readonly<Record<string, SpanSaid>>
  /** Each week read, its work as home keeps it. */
  readonly weeks: Readonly<Record<string, HomeWork>>
  /**
   * The span home holds open, once nothing this phone kept waits; undefined
   * while something does or home wasn't read.
   */
  readonly open: OpenSpan | null | undefined
}

/**
 * Sends each event of `events` home doesn't hold (`atHome`, by `eventKey`),
 * then reads each of `weeks`, and the week of each span another device
 * started that home took this phone's answer to (WKT1): only home's answer
 * names it. Throws what `send` throws when home doesn't
 * answer, or the run is stopped: `into` has what home said by then.
 */
export async function exchangeWorkSpans(
  send: HomeCall,
  events: ReadonlyArray<SpanEvent>,
  atHome: (key: string) => EventAtHome,
  weeks: ReadonlyArray<string>,
  into: SpansHeard = { said: {}, weeks: {} }
): Promise<SpansExchanged> {
  const { said } = into
  const heard = (key: string): EventAtHome => {
    const answer = said[key]
    if (answer === "held" || answer === "refused") return answer
    return atHome(key)
  }
  // A close goes nowhere once its start is refused: it is refused with it.
  const now = (key: string): EventAtHome => {
    const [id = "", kind] = key.split("/")
    if (kind === "close" && heard(`${id}/start`) === "refused") {
      return "refused"
    }
    return heard(key)
  }
  const result = (
    exchanged: HomeExchanged,
    read: Record<string, HomeWork> = {},
    open: OpenSpan | null | undefined = undefined
  ): SpansExchanged => ({ exchanged, said, weeks: read, open })
  const startsHere = new Set(
    events.filter((each) => each.kind === "start").map((each) => each.id)
  )

  /**
   * The close of each span another device started that home took here, and the
   * week it names: held only once that week is read, since nothing else on
   * this phone names it and the close would not go again (WKT1).
   */
  const answeredHere = new Map<string, string>()
  // One at a time, in the order kept, so a start held in this run lets its
  // close go in the same run.
  for (const event of events) {
    if (now(eventKey(event)) !== "waiting") continue
    if (event.kind === "close" && startsHere.has(event.id)) {
      if (now(`${event.id}/start`) !== "held") continue
    }
    const answer = await send(
      "POST",
      `${SPANS_PATH}/${event.kind}`,
      JSON.stringify(wireOf(event))
    )
    if (answer.status === 401) return result({ kind: "forgotten" })
    said[eventKey(event)] = spanSaid(event, answer)
    if (event.kind === "close" && !startsHere.has(event.id)) {
      const written = readAs(WrittenSchema, answer.body)
      if (written !== null && said[eventKey(event)] === "held") {
        answeredHere.set(eventKey(event), written.span.week)
        said[eventKey(event)] = "again"
      }
    }
  }

  const read = into.weeks
  let open: OpenSpan | null | undefined
  let failed: HomeExchanged | null = null
  for (const week of new Set([...weeks, ...answeredHere.values()])) {
    const answer = await send(
      "GET",
      `${SPANS_PATH}?week=${encodeURIComponent(week)}`
    )
    if (answer.status === 401) return result({ kind: "forgotten" }, read)
    // A week home can't give keeps none of the others.
    const spans =
      answer.status === 200 ? readAs(WeekSpansSchema, answer.body) : null
    if (spans === null) {
      failed ??=
        answer.status === 200
          ? { kind: "failed", why: "the work spans: unreadable" }
          : unexpectedAnswer("the work spans", answer.status)
      continue
    }
    read[week] = { spans: spans.spans, desk: spans.desk }
    for (const [key, of] of answeredHere) if (of === week) said[key] = "held"
    open = spans.open === null ? null : openOfHome(spans.open)
  }
  // A close on its way too: home still holds its span open.
  const waits = events.some((event) => now(eventKey(event)) === "waiting")
  return result(failed ?? { kind: "synced" }, read, waits ? undefined : open)
}
