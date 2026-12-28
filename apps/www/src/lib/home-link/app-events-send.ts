/**
 * How the app events go home (CK2, #2381): each event waiting on this phone
 * (`@/lib/app-events`) once, oldest first, by `sendWhole` (paulgsc/server
 * `handlers::app_events`). One home holds exactly as sent leaves the phone,
 * and nothing else does. One home refuses stays here, remembered under the
 * pairing (`./sent`), and is offered again once home runs another version
 * (RFA1). The lane is `./app-events`.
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

/** The events waiting, those the home of `sent` refused left out. */
export function appEventsGoing(sent: Sent | null): ReadonlyArray<AppEvent> {
  if (sent === null) return appEventsWaiting()
  const here = refusedHere.get(sayer(sent.pairing))
  return appEventsWaiting().filter(
    ({ id }) => !(id in sent.appEvents) && here?.has(id) !== true
  )
}

/** One exchange under `pairing`: what waits goes, and what home holds leaves the phone, while that stands. */
export async function exchangeAppEvents(
  send: HomeCall,
  storage: KeyedStorage | null,
  { pairing, stands }: Under
): Promise<HomeExchanged> {
  const report = emptyLogReport()
  const going = [...appEventsGoing(readSent(storage, pairing))].reverse()
  const held = new Set<string>()
  const remember = (refused: Readonly<Record<string, string>>): void => {
    const here = new Set(appEventsWaiting().map(({ id }) => id))
    rememberSent(
      storage,
      readSent(storage, pairing),
      { appEvents: refused },
      { appEvents: (id) => here.has(id) }
    )
  }
  try {
    await sendWhole(
      APP_EVENTS,
      going,
      send,
      report,
      (id) => held.add(id),
      // As each is refused, under the version heard by then: another heard
      // while the run goes on lets it go again.
      (id) => {
        const by = sayer(pairing)
        refusedHere.set(by, (refusedHere.get(by) ?? new Set()).add(id))
        remember({ [id]: "refused" })
      }
    )
  } finally {
    // What home holds, as this run heard it, however the run ended.
    if (stands()) letGoHeldAppEvents(held)
    const here = new Set(appEventsWaiting().map(({ id }) => id))
    const { appEvents } = readSent(storage, pairing)
    if (Object.keys(appEvents).some((id) => !here.has(id))) remember({})
  }
  return sentOutcome(report)
}
