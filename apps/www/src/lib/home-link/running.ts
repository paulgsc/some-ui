/**
 * Tells the paired home how this phone is running (#4345, C2975): one
 * `PUT /phone/running` of `lib/phone-running/model`'s report, sent where it
 * differs from what home last kept, and once a day with what is left here. It goes through the link's `tell`,
 * beside the drain and in no one's place, so it arrives while a lane is stuck or a long backlog
 * holds the drain, which is when it is worth most; and what it needs to go
 * is nothing this phone must first find room to keep.
 *
 * `watchRunning` names its moments: the phone found paired (the app's start,
 * or a new pairing), the app back in front, the drain done for
 * `SETTLED_MS` (so a run of lanes is told once, as it ends), and, for one
 * still to go, home done being busy or answering again after a stretch away,
 * or home running another version than the one that refused it (RFA1). Each
 * only with the app in front; one home failed at waits for the next of the
 * others. What waits is said to be left only once the phone has tried to send
 * it since the app came to the front (#4582): lanes ran once home had answered
 * something since then (`./answered`), and have been quiet that long or
 * `TRYING_MS` have passed. One made sooner would
 * call left what is about to go. A run that ends in no answer has tried too,
 * and is told of once home answers something else. It is
 * never the try a hold away from home ends
 * with (AW1): it waits for something else to find home there.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { notKeptSoFar } from "@some-ui/intent-kit"

import { deviceStorage } from "@/lib/device-backend/storage-view"
import { failureTally } from "@/lib/failure-log"
import { permissionsOff } from "@/lib/phone-permissions"
import { orNull } from "@/lib/phone-running/bounded"
import type { PhoneRunning, Trying } from "@/lib/phone-running/model"
import { leftOf, reportOf, usedPercent } from "@/lib/phone-running/model"
import type { Running } from "@/lib/phone-running/runtime"
import { createRunning } from "@/lib/phone-running/runtime"

import { lastAnswer, subscribeAnswers } from "./answered"
import type { HomeLink } from "./contract"
import { homeTakes } from "./home-takes"
import { homeVersion } from "./home-version"
import { homeLink, LINK_CLOCK, pairing } from "./index"
import type { HomeLinkState } from "./model"
import { drainFree, homeBusy, pairingIn, samePairing } from "./model"
import { runningCounts } from "./running-counts"
import { onHomeVersion } from "./serves-now"
import { asked } from "./while-busy"

/** How long the drain is quiet before what it left is told. */
export const SETTLED_MS = 10_000

/** How long after its first run a phone never quiet has tried all the same: held by a recording home never answers for, or by a backlog. An opening shorter than this, never quiet, says nothing of what is left. */
export const TRYING_MS = 120_000

/** How much of its room the phone has used, or null when it can't say. */
const roomUsed = (): Promise<number | null> =>
  orNull(async () => {
    const { databaseBytes, webViewBytes, quotaBytes } =
      await deviceStorage.measure()
    // None at all is an estimate Android didn't give (`webViewBytes`).
    if (webViewBytes === 0) return null
    return usedPercent(databaseBytes + webViewBytes, quotaBytes)
  })

/** From this contract epoch on, home takes what is left on a phone (#4582). */
const TAKES_LEFT = 58

/** This phone now, as home is told it. */
async function readRunning(id: string, trying: Trying): Promise<PhoneRunning> {
  const [{ made, ...counts }, used, off] = await Promise.all([
    runningCounts({ kind: "paired", id }),
    roomUsed(),
    orNull(permissionsOff),
  ])
  // Asked at each telling: an older home refuses the whole report for it.
  const oldest = homeTakes(TAKES_LEFT)
    ? leftOf({ ...counts, made }, trying)
    : null
  return reportOf({
    build: import.meta.env.VITE_BUILD_COMMIT || null,
    builtAt: import.meta.env.VITE_BUILD_COMMITTED_AT || null,
    ...counts,
    ...(oldest === null ? {} : { oldest }),
    room: { usedPercent: used, notKept: notKeptSoFar() },
    off,
    failures: failureTally(),
  })
}

let running: Running | null = null

/** The one teller of this page load. */
function phoneRunning(): Running {
  running ??= createRunning({
    read: readRunning,
    send: async (body) => {
      const said = await asked(() => homeLink().tell("/phone/running", body))
      return said.kind === "answered"
        ? { kind: "answered", status: said.answer.status }
        : said
    },
    pairing: () => {
      const now = pairing()
      return now.kind === "paired" ? now.id : null
    },
    version: homeVersion,
    storage: localStorageOrNull,
    now: LINK_CLOCK.now,
  })
  return running
}

type WatchPorts = {
  readonly link: Pick<HomeLink, "getSnapshot" | "subscribe">
  readonly now: () => number
  readonly doc: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >
  readonly onVersion: (listener: () => void) => () => void
  /** When home last answered anything, by `now`; null since the page loaded. */
  readonly lastAnswer: () => number | null
  readonly onAnswer: (listener: () => void) => () => void
}

const PORTS = (): WatchPorts => ({
  link: homeLink(),
  now: LINK_CLOCK.now,
  doc: document,
  onVersion: onHomeVersion,
  lastAnswer,
  onAnswer: subscribeAnswers,
})

/** Has `teller` tell home at its moments, until the returned stop. */
export function watchRunning(
  teller: Running = phoneRunning(),
  { link, now, doc, onVersion, lastAnswer, onAnswer }: WatchPorts = PORTS()
): () => void {
  /** Whether home is there to be told, as far as the link knows. */
  const isFree = (state: HomeLinkState): boolean =>
    state.away === null && !homeBusy(state, now())

  let at = link.getSnapshot()
  let free = isFree(at)
  /** A telling that came due while home wasn't there. */
  let due = false
  let settling: ReturnType<typeof setTimeout> | null = null
  /** When the app came to the front, or was paired anew there. */
  let frontSince = now()
  /** Since then: a lane ran with home there, and has had its time. */
  let hasRun = false
  let hasTried = false
  let trying: ReturnType<typeof setTimeout> | null = null
  const stopWaiting = (): void => {
    if (trying !== null) clearTimeout(trying)
    if (settling !== null) clearTimeout(settling)
  }
  const startOver = (): void => {
    stopWaiting()
    frontSince = now()
    hasRun = false
    hasTried = false
  }

  const tell = (): void => {
    const state = link.getSnapshot()
    if (pairingIn(state).kind !== "paired") return
    if (doc.visibilityState !== "visible") return
    due = !isFree(state)
    if (!due) void teller.tell(hasTried)
  }
  const onTimeUp = (): void => {
    stopWaiting()
    hasTried ||= hasRun
    tell()
  }
  /** Notes a lane's run under way in `at`, and gives the first its time. */
  const seeRun = (): void => {
    if (hasRun || at.drain.kind !== "draining" || !free) return
    // Not yet found away isn't being there: only an answer says home is.
    if ((lastAnswer() ?? -Infinity) < frontSince) return
    hasRun = true
    trying = setTimeout(onTimeUp, TRYING_MS)
  }

  const onLink = (): void => {
    const before = at
    const wasFree = free
    at = link.getSnapshot()
    free = isFree(at)
    if (!samePairing(pairingIn(at), pairingIn(before))) {
      startOver()
      tell()
      return
    }
    seeRun()
    if (!drainFree(at)) {
      if (settling !== null) clearTimeout(settling)
    } else if (!drainFree(before)) {
      settling = setTimeout(onTimeUp, SETTLED_MS)
    }
    // One turned away is told only once the way home frees after it, so
    // nothing its own request does to the link asks for another.
    if (free && !wasFree && (due || teller.owes() === "send")) tell()
  }
  const onVisible = (): void => {
    // Both ways: a run stopped as the app was put away has tried nothing.
    startOver()
    // One may be under way already.
    seeRun()
    tell()
  }
  const onVersionHeard = (): void => {
    if (teller.owes() === "version") tell()
  }

  const unlink = link.subscribe(onLink)
  const unhear = onVersion(onVersionHeard)
  const unanswer = onAnswer(seeRun)
  doc.addEventListener("visibilitychange", onVisible)
  seeRun()
  tell()
  return () => {
    unlink()
    unhear()
    unanswer()
    doc.removeEventListener("visibilitychange", onVisible)
    stopWaiting()
  }
}
