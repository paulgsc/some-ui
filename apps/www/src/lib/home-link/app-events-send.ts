/**
 * How the app events go home (CK2, #2381): each event waiting on this phone
 * (`@/lib/app-events`) once, oldest first, by `sendWhole` (paulgsc/server
 * `handlers::app_events`). One home holds exactly as sent leaves the phone,
 * and nothing else does. One home refuses stays here, remembered under the
 * pairing (`./sent`), and is offered again once home runs another version
 * (RFA1), one first (HERD12, C3107): home refuses an event for its shape (a
 * kind, a field or a sort of value it doesn't take), so of those made alike
 * the newest goes ahead. Home taking it, the rest wait as new ones do and go
 * after it; refusing it, they wait for the next version with it, at one
 * request and not hundreds, and another of them goes first then, so one home
 * will never take holds back the others for no longer than that. The lane is
 * `./app-events`.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"

import type { AppEvent } from "@/lib/app-events"
import { appEventsWaiting, letGoHeldAppEvents } from "@/lib/app-events"

import { homeVersion } from "./home-version"
import type { Under } from "./lanes"
import type { WholeLane } from "./leetype-log"
import { emptyLogReport, sendWhole, sentOutcome } from "./leetype-log"
import type { Sent } from "./sent"
import { readSent, rememberSent } from "./sent"

const APP_EVENTS: WholeLane<AppEvent> = {
  path: "/app-events",
  wire: (event) => event,
  key: "event",
  id: (event) => event.id,
}

/**
 * What a home refused in this launch, by its pairing and the version it had
 * said it runs: a phone too full to write a refusal down offers it no more
 * till the app starts again.
 */
const refusedHere = new Map<string, Set<string>>()
const sayer = (pairing: string): string => `${pairing} ${homeVersion() ?? ""}`

/** How one that went ahead of those made alike and was refused is remembered. */
const FIRST = "refused first"

/**
 * What home said of an event: `refused` by the version heard now, or by
 * another, `again`; `tried` where it went first then, so another goes first
 * now. Null where it refused it at none.
 */
type Said = "refused" | "again" | "tried" | null

function sayings(sent: Sent): (id: string) => Said {
  const by = sayer(sent.pairing)
  const here = refusedHere.get(by)
  const before = refusedBefore(sent.pairing)
  return (id) => {
    const word = sent.appEvents[id]
    if (here?.has(id) === true) return "refused"
    if (word === "refused" || word === FIRST) return "refused"
    if (word === "again first") return "tried"
    return word === "again" || before.some((ids) => ids.has(id))
      ? "again"
      : null
  }
}

/** What each other version of `pairing`'s home refused, this launch. */
const refusedBefore = (pairing: string): ReadonlyArray<Set<string>> =>
  [...refusedHere].flatMap(([key, ids]) =>
    key !== sayer(pairing) && key.startsWith(`${pairing} `) ? [ids] : []
  )

/** The events waiting, those the home of `sent` refused left out. */
export function appEventsGoing(sent: Sent | null): ReadonlyArray<AppEvent> {
  if (sent === null) return appEventsWaiting()
  const said = sayings(sent)
  return appEventsWaiting().filter(({ id }) => said(id) !== "refused")
}

/** The sort of value home tells apart: a whole number from any other, and none from some. */
function sortOf(value: unknown): string {
  if (typeof value !== "number") return value === null ? "none" : typeof value
  return Number.isInteger(value) && value >= 0 ? "whole" : "number"
}

/** How `event` is made: its family, its kind, and the sort of each value it carries. */
const madeAs = (event: AppEvent): string =>
  [
    event.family === "outcome" ? "" : event.kind,
    ...Object.entries(event)
      .map(([field, value]) => `${field}:${sortOf(value)}`)
      .sort(),
  ].join(" ")

/** How many of those made alike are tried while home gives no word on one. */
const TRIED_AT_ONCE = 3

/** One exchange under `pairing`: what waits goes, and what home holds leaves the phone, while that stands. */
export async function exchangeAppEvents(
  send: HomeCall,
  storage: KeyedStorage | null,
  { pairing, stands }: Under
): Promise<HomeExchanged> {
  const report = emptyLogReport()
  const sent = readSent(storage, pairing)
  const said = sayings(sent)
  // Newest first, as they are kept.
  const going = appEventsGoing(sent)
  const alike = new Map<string, Array<AppEvent>>()
  for (const event of going) {
    if (said(event.id) === null) continue
    const as = madeAs(event)
    alike.set(as, [...(alike.get(as) ?? []), event])
  }
  const held = new Set<string>()
  const remember = (
    refused: Readonly<Record<string, string>>,
    taken: ReadonlySet<string> = new Set()
  ): void => {
    const here = new Set(appEventsWaiting().map(({ id }) => id))
    rememberSent(
      storage,
      readSent(storage, pairing),
      { appEvents: refused },
      { appEvents: (id) => here.has(id) && !taken.has(id) }
    )
  }
  // Under the version heard by then: another heard while the run goes on
  // lets them go again.
  const refuse = (words: Readonly<Record<string, string>>): void => {
    const by = sayer(pairing)
    refusedHere.set(
      by,
      new Set([
        ...(refusedHere.get(by) ?? new Set<string>()),
        ...Object.keys(words),
      ])
    )
    remember(words)
  }
  /** Sends `events`, oldest first; `refused` hears each home refused. */
  const offer = (
    events: ReadonlyArray<AppEvent>,
    refused = (id: string): void => refuse({ [id]: "refused" })
  ): Promise<void> =>
    sendWhole(
      APP_EVENTS,
      [...events].reverse(),
      send,
      report,
      (id) => held.add(id),
      refused
    )
  /** Each that went first in this run: none goes twice. */
  const went = new Set<string>()
  const isOver = (): boolean =>
    report.forgotten || report.unreachable || !stands()

  /** Offers one of `events`, made alike; whether home takes them. */
  const takes = async (events: ReadonlyArray<AppEvent>): Promise<boolean> => {
    const isTried = ({ id }: AppEvent): boolean => said(id) === "tried"
    const untried = events.filter((event) => !isTried(event))
    // Each has had its turn: they begin again.
    const inTurn = untried.length > 0 ? untried : events
    for (const first of inTurn.slice(0, TRIED_AT_ONCE)) {
      const by = sayer(pairing)
      const refusals = report.refused
      went.add(first.id)
      await offer([first], () => {
        // Another version heard meanwhile hasn't answered for them.
        if (sayer(pairing) !== by) return
        const isLast = untried.length <= 1
        refuse(
          Object.fromEntries(
            events.map((event) => [
              event.id,
              event === first || (isTried(event) && !isLast)
                ? FIRST
                : "refused",
            ])
          )
        )
      })
      if (held.has(first.id)) return true
      if (report.refused > refusals || isOver()) return false
    }
    return false
  }

  try {
    await offer(going.filter(({ id }) => said(id) === null))
    for (const events of alike.values()) {
      if (isOver()) break
      if (!(await takes(events)) || !stands()) continue
      // Home takes them: each waits as a new one does, however this run ends.
      const taken = new Set(events.map(({ id }) => id))
      for (const ids of refusedBefore(pairing))
        for (const id of taken) ids.delete(id)
      remember({}, taken)
      await offer(events.filter(({ id }) => !went.has(id)))
    }
  } finally {
    // What home holds, as this run heard it, however the run ended.
    if (stands()) letGoHeldAppEvents(held)
    const here = new Set(appEventsWaiting().map(({ id }) => id))
    const { appEvents } = readSent(storage, pairing)
    if (Object.keys(appEvents).some((id) => !here.has(id))) remember({})
  }
  return sentOutcome(report)
}
