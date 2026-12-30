/**
 * The runtime behind `./serves-model`: it asks home whether it serves this
 * build (`./compat-read`) at the moments that model names, one ask at a
 * time, and keeps what home said for the marks (`./lanes`' `useServes`).
 *
 * `watchServes` hears those moments: the phone found paired (the app's
 * start, or a new pairing), the app back in the foreground, a request
 * answered not found other than as home's JSON error (a route home lacks),
 * and, while home last said it is updating or the last ask found no answer,
 * home heard again after a stretch it didn't answer, or that stretch's hold
 * ending (`back`, HR1: home's restart over, or the phone back on its
 * network, or worth another look);
 * `servesRefresher` hears a pull. Any ask the link turned away or home was
 * too busy for, a pull's too, is asked once more at the link's next change.
 * Never on a timer of its own.
 */
import type { Refresher } from "@/lib/pull-refresh/refreshers"

import type { CompatAsked } from "./compat-read"
import type { HomeLinkState } from "./model"
import { pairingIn, samePairing } from "./model"
import type { ServesEvent, ServesState } from "./serves-model"
import { homeVersionOf, INITIAL_SERVES, servesOf, step } from "./serves-model"

/**
 * Who the last ask that ended went unanswered for: the link, which turned it
 * away (or home was busy), or home, which didn't answer. Null once answered.
 */
type Owed = "link" | "home" | null

export type ServesPorts = {
  /** One ask of home, for the version this build was made against. */
  read: () => Promise<CompatAsked>
  now: () => number
  /** Told the version home said it runs, at each answer that names one (VO4). */
  heard?: (version: string) => void
}

export type ServesRun = {
  getSnapshot: () => ServesState
  subscribe: (listener: () => void) => () => void
  /** Asks, unless the model says not now; resolves to how that ask ended. */
  ask: (
    why: Extract<ServesEvent, { type: "ask" }>["why"]
  ) => Promise<CompatAsked["kind"] | null>
  /** The phone is no longer paired: what home said is forgotten. */
  forget: () => void
  /** Whether the last ask that ended is to be asked again, and when (`Owed`). */
  owes: () => Owed
}

export function createServes(ports: ServesPorts): ServesRun {
  let state = INITIAL_SERVES
  // Moves when the pairing is forgotten, so an answer from before it drops.
  let generation = 0
  let owed: Owed = null
  const listeners = new Set<() => void>()
  const dispatch = (event: ServesEvent): void => {
    const next = step(state, event)
    if (next === state) return
    state = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => state,
    subscribe(listener): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async ask(why): Promise<CompatAsked["kind"] | null> {
      const before = state
      dispatch({ type: "ask", why, at: ports.now() })
      // The model may note something of the moment and still say not now.
      if (before.asking || !state.asking) return null
      const asked = generation
      const answered = await ports.read()
      if (asked !== generation) return null
      owed =
        answered.kind === "busy"
          ? "link"
          : answered.kind === "unreachable"
            ? "home"
            : null
      if (answered.kind === "answered") {
        dispatch({ type: "answered", serves: servesOf(answered.answer) })
        const version = homeVersionOf(answered.answer)
        if (version !== null) ports.heard?.(version)
      } else if (answered.kind === "unpaired") {
        dispatch({ type: "unpaired" })
      } else {
        dispatch({ type: "unanswered" })
      }
      return answered.kind
    },
    owes: () => owed,
    forget(): void {
      generation += 1
      owed = null
      dispatch({ type: "unpaired" })
    },
  }
}

/** What the watch hears: the link, and whether the app is in front. */
export type ServesWatchPorts = {
  link: {
    getSnapshot: () => HomeLinkState
    subscribe: (listener: () => void) => () => void
    onMissing: (listener: () => void) => () => void
  }
  doc: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >
}

/** Asks `serves` at its moments until the returned unsubscribe is called. */
export function watchServes(
  serves: ServesRun,
  { link, doc }: ServesWatchPorts
): () => void {
  let pairing = pairingIn(link.getSnapshot())
  let releases = link.getSnapshot().awayReleases
  const ask = (why: "start" | "front" | "missing" | "back"): void => {
    if (pairing.kind !== "paired" || doc.visibilityState !== "visible") return
    void serves.ask(why)
  }

  const onLink = (): void => {
    const state = link.getSnapshot()
    const now = pairingIn(state)
    const released = state.awayReleases > releases
    releases = state.awayReleases
    if (!samePairing(now, pairing)) {
      pairing = now
      // What another home said is no word of this one: nothing known is kept,
      // and reading or unpaired, nothing is asked.
      serves.forget()
      ask("start")
    } else if (serves.owes() === "link" && !serves.getSnapshot().asking) {
      ask("start")
    } else if (
      released &&
      (serves.owes() === "home" || serves.getSnapshot().serves === "updating")
    ) {
      ask("back")
    }
  }
  const onFront = (): void => {
    ask("front")
  }
  const onMissing = (): void => {
    ask("missing")
  }

  const unsubscribeLink = link.subscribe(onLink)
  const unsubscribeMissing = link.onMissing(onMissing)
  doc.addEventListener("visibilitychange", onFront)
  ask("start")
  return () => {
    unsubscribeLink()
    unsubscribeMissing()
    doc.removeEventListener("visibilitychange", onFront)
  }
}

/** A pull's ask (`lib/pull-refresh`): the person asked to read home again. */
export function servesRefresher(serves: ServesRun): Refresher {
  return {
    what: "whether home works with this version of the app",
    // How it went shows on the marks; a pull never fails on it.
    unsaid: true,
    checkAgain: () => serves.ask("pull").then(() => undefined),
  }
}
