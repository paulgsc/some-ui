/**
 * The work tracker's spans (RR26, paulgsc/some-ui#3250; paulgsc/server#1008),
 * in the Rust Rounds lane after what it keeps for good (`./rust-kept`): each
 * start and close this phone kept (`@some-ui/rust-rounds`' `workSpans`, the
 * outbox) that home doesn't hold goes as kept, then the weeks the tracker
 * draws are read back (`exchangeWorkSpans`, the one reading of home's
 * answers about spans).
 *
 * What home said of each event is remembered under the pairing (`./sent`'s
 * `rustSpans`): `held`, or `refused`, which is sent again only once home is
 * another version (RFA1): a span this phone closed, so none it left open
 * reads as open on home. The tracker reads it as refused until home answers.
 * Lost, it only means sending again, which home answers as unchanged, or
 * refuses the same way. The phone lets go of nothing here.
 *
 * What home last said of the span open now lives for the page load: the
 * tracker reads it (`spansOpenAtHome`, undefined until a run has heard it
 * with nothing of this phone's waiting). What it said of the weeks is kept
 * (`./work-weeks-copy`), for the week's time (`homeWeekSpans`).
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import type {
  EventAtHome,
  HomeSpan,
  OpenSpan,
  SpanEvent,
  SpanSaid,
  SpansExchanged,
} from "@some-ui/rust-rounds"
import { eventKey, exchangeWorkSpans, workSpans } from "@some-ui/rust-rounds"

import { browserLocalStorage } from "@/lib/tenant/storage"

import { pairing } from "./index"
import type { Pairing } from "./model"
import { whenPairingKnown } from "./pairing-known"
import type { Sent } from "./sent"
import { readSent, rememberSent, heldUnder } from "./sent"
import { homeWeekIn, keepHomeWeeks } from "./work-weeks-copy"

/** The most weeks one run asks for by itself (`exchangeWorkSpans` adds that of a span answered here). */
const WEEK_READS = 3

let heardOpen: OpenSpan | null | undefined
const listeners = new Set<() => void>()

/** The span home holds open, once a run heard it with nothing waiting. */
export const spansOpenAtHome = (): OpenSpan | null | undefined => heardOpen

/** Week `week`'s spans as home last said, under the pairing held now. */
export const homeWeekSpans = (week: string): ReadonlyArray<HomeSpan> =>
  homeWeekIn(browserLocalStorage, pairing(), week)

/**
 * Calls `listener` each time a run hears home on spans, and once the pairing
 * is read when it isn't yet: what home said of each is kept under it, so a
 * start home refused reads as waiting until then (PO1). Returns the stop.
 */
export function onSpansHeard(listener: () => void): () => void {
  listeners.add(listener)
  const stop =
    pairing().kind === "reading"
      ? whenPairingKnown(listener)
      : (): void => undefined
  return () => {
    stop()
    listeners.delete(listener)
  }
}

/**
 * What `memory` says home holds of each event, by `eventKey`: a close is
 * refused with its start, since home holds no start for it to close.
 */
export function spanAtHome(memory: Sent | null): (key: string) => EventAtHome {
  const said = (key: string): EventAtHome => {
    const word = memory?.rustSpans[key]
    if (word === "again") return "refused"
    return word === "held" || word === "refused" ? word : "waiting"
  }
  return (key) => {
    const [id = "", kind] = key.split("/")
    if (kind === "close" && said(`${id}/start`) === "refused") {
      return "refused"
    }
    return said(key)
  }
}

/**
 * Which of `events` home refused and are to be offered again (RFA1), by
 * `eventKey`: those of a span closed here, since home would hold one never
 * closed as open.
 */
function spansAgain(
  memory: Sent | null,
  events: ReadonlyArray<SpanEvent>
): (key: string) => boolean {
  const closed = new Set(
    events.filter((each) => each.kind === "close").map((each) => each.id)
  )
  const word = (key: string): boolean => memory?.rustSpans[key] === "again"
  return (key) => {
    const [id = ""] = key.split("/")
    return closed.has(id) && (word(key) || word(`${id}/start`))
  }
}

/** What home said of the event, under the pairing held now. */
export const spanEventAtHome = (key: string): EventAtHome =>
  spanAtHome(heldUnder(browserLocalStorage, pairing()))(key)

/** Each event's key and what home holds of it: the lane's revision. */
export const spansRevision = (): string => {
  const events = workSpans(browserLocalStorage).list() ?? []
  const memory = heldUnder(browserLocalStorage, pairing())
  const atHome = spanAtHome(memory)
  const again = spansAgain(memory, events)
  return events
    .map(eventKey)
    .map((key) => `${key}@${again(key) ? "again" : atHome(key)}`)
    .join("|")
}

/** The weeks a run reads: `current`, then those with an event waiting. */
function weeksToRead(
  events: ReadonlyArray<SpanEvent>,
  atHome: (key: string) => EventAtHome,
  current: string | null
): Array<string> {
  const startWeek = new Map(
    events.flatMap((each) =>
      each.kind === "start" ? [[each.id, each.week] as const] : []
    )
  )
  const waiting = events.flatMap((event) => {
    if (atHome(eventKey(event)) !== "waiting") return []
    const week = startWeek.get(event.id)
    return week === undefined ? [] : [week]
  })
  return [
    ...new Set([...(current === null ? [] : [current]), ...waiting]),
  ].slice(0, WEEK_READS)
}

/**
 * Sends each event home doesn't hold, then reads back `current` and the
 * weeks of what was waiting, under `pairing`. What home refused and is to be
 * offered again (RFA1) goes with them, in the order kept, since home takes no
 * start before its latest close; but not while home has another span open,
 * which it would answer for first, so that is read before. Throws what
 * `send` throws when home doesn't answer.
 */
export async function sendRustSpans(
  send: HomeCall,
  storage: KeyedStorage | null,
  pairing: string,
  current: string | null
): Promise<HomeExchanged> {
  const events = workSpans(storage).list() ?? []
  const run = async (
    atHome: (key: string) => EventAtHome,
    weeks: ReadonlyArray<string>
  ): Promise<SpansExchanged> => {
    const heard: Record<string, SpanSaid> = {}
    let isDone = false
    try {
      const done = await exchangeWorkSpans(send, events, atHome, weeks, heard)
      isDone = true
      keepHomeWeeks(storage, pairing, done.weeks)
      return done
    } finally {
      // However the run ended: what home took never goes again (KAA1). But the
      // week of a span another device started is known by home's answer to its
      // close alone, so one not read back yet goes again, for that (WKT1).
      const hasWeek = (key: string): boolean =>
        isDone ||
        key.endsWith("/start") ||
        events.some((e) => e.kind === "start" && key === `${e.id}/close`)
      const said = Object.fromEntries(
        Object.entries(heard).filter(
          ([key, word]) => word !== "again" && hasWeek(key)
        )
      )
      if (Object.keys(said).length > 0)
        rememberSent(storage, readSent(storage, pairing), { rustSpans: said })
      // What home has open moved with them, and wasn't read.
      if (!isDone && Object.keys(heard).length > 0) heardOpen = undefined
    }
  }

  const memory = readSent(storage, pairing)
  const again = spansAgain(memory, events)
  const atHome = spanAtHome(memory)
  const orAgain = (key: string): EventAtHome =>
    again(key) ? "waiting" : atHome(key)
  const weeks = weeksToRead(events, orAgain, current)
  const offered = events.filter((event) => again(eventKey(event)))
  let isFree = false
  try {
    if (offered.length > 0) {
      const { exchanged, open } = await run(() => "held", weeks.slice(0, 1))
      if (exchanged.kind === "forgotten") return exchanged
      // Unread, `open` is undefined: only what is new goes. One of its own left
      // open is what a close still to go is for.
      isFree = open === null || offered.some((event) => event.id === open?.id)
    }
    const done = await run(isFree ? orAgain : atHome, weeks)
    heardOpen = done.open
    return done.exchanged
  } finally {
    // Told once, however the run ends, and only with what is open known: told
    // between a start held and that, the tracker would read nothing as open
    // and drop the owner's answer.
    for (const listener of listeners) listener()
  }
}

/**
 * The spans kept here with a start or a close that goes at the next run, by
 * id: one home hasn't answered, or one another version of it refused (RFA1).
 */
const spansWaiting = (
  storage: KeyedStorage | null,
  pairing: Pairing
): ReadonlyArray<string> => {
  const events = workSpans(storage).list() ?? []
  const memory = heldUnder(storage, pairing)
  const atHome = spanAtHome(memory)
  const again = spansAgain(memory, events)
  const waiting = events.filter((event) => {
    const key = eventKey(event)
    return again(key) || atHome(key) === "waiting"
  })
  return [...new Set(waiting.map((event) => event.id))]
}

/** The spans kept here that home didn't take, by id. */
export const spansRefused = (
  storage: KeyedStorage | null,
  pairing: Pairing
): ReadonlyArray<string> => {
  const atHome = spanAtHome(heldUnder(storage, pairing))
  const refused = (workSpans(storage).list() ?? []).filter(
    (event) => atHome(eventKey(event)) === "refused"
  )
  return [...new Set(refused.map((event) => event.id))]
}

/** Of the spans kept here, how many home holds, how many wait for it, and how many it didn't take. */
export function spansCounts(
  storage: KeyedStorage | null,
  pairing: Pairing
): {
  readonly held: number
  readonly waiting: number
  readonly refused: number
} {
  const all = new Set((workSpans(storage).list() ?? []).map(({ id }) => id))
  const waiting = new Set(spansWaiting(storage, pairing))
  // One another version of home refused goes again: it waits.
  const refused = spansRefused(storage, pairing).filter(
    (id) => !waiting.has(id)
  ).length
  return {
    held: all.size - waiting.size - refused,
    waiting: waiting.size,
    refused,
  }
}
