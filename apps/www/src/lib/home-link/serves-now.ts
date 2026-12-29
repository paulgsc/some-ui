/**
 * The one ask of whether home works with this build, per page load
 * (`./serves`), and what home last said: the marks read it (`./lanes`), and
 * the voice lane holds a note home before this build's epoch would refuse
 * (`./voice-candidates`, RR24) until home says it serves this build.
 */
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"

import { askCompat } from "./compat-read"
import { homeLink, LINK_CLOCK } from "./index"
import { drainStopping } from "./model"
import { heardHomeVersion } from "./refused-again"
import type { ServesRun } from "./serves"
import { createServes } from "./serves"
import type { Serves } from "./serves-model"

let serves: ServesRun | null = null
const listeners = new Set<() => void>()
const versionListeners = new Set<(version: string) => void>()

/** The ask, made once. */
export function servesRun(): ServesRun {
  if (serves === null) {
    serves = createServes({
      read: () => askCompat(SERVER_CONTRACT_EPOCH),
      now: LINK_CLOCK.now,
      heard: (version) => {
        heardHomeVersion(version)
        for (const listener of versionListeners) listener(version)
      },
    })
    // Only what home says matters to a listener, never the ask's own steps.
    let said = serves.getSnapshot().serves
    serves.subscribe(() => {
      const now = serves?.getSnapshot().serves ?? null
      if (now === said) return
      said = now
      for (const listener of listeners) listener()
    })
  }
  return serves
}

/**
 * Calls `listener` each time what home says of this build changes,
 * whether or not the ask has been made yet: a lane holding what home must
 * serve first (RR24) moves as soon as home says it does. Never asks.
 */
export function onServes(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Calls `listener` with the version home says it runs, each time it says so
 * (the voice lane tries again what another version refused, VO4). Never asks.
 */
export function onHomeVersion(listener: (version: string) => void): () => void {
  versionListeners.add(listener)
  return () => {
    versionListeners.delete(listener)
  }
}

/**
 * What home last said of this build; null when it said nothing on this
 * pairing, or nothing has asked yet (the app shell's `useHomeServes` asks).
 * Reading it never asks.
 */
export const servesNow = (): Serves | null =>
  serves?.getSnapshot().serves ?? null

/**
 * The same, once the ask under way has ended, or the first has: what home
 * said by then, or in `within` ms. A run that settles something for good by it
 * waits so, since the link answers the ask beside the run. A run told to stop
 * waits no more: a person's tap waits for it to end. Never asks.
 */
export function servesSoon(within: number): Promise<Serves | null> {
  const run = servesRun()
  const link = homeLink()
  const isStopped = (): boolean => drainStopping(link.getSnapshot())
  const hasEnded = (): boolean => {
    const { serves: said, asking, askedAt } = run.getSnapshot()
    return !asking && (said !== null || askedAt !== null)
  }
  return new Promise((resolve) => {
    if (hasEnded() || isStopped()) {
      resolve(servesNow())
      return
    }
    const end = (): void => {
      clearTimeout(timer)
      unheard()
      unwatch()
      resolve(servesNow())
    }
    const timer = setTimeout(end, within)
    const unheard = run.subscribe(() => {
      if (hasEnded()) end()
    })
    const unwatch = link.subscribe(() => {
      if (isStopped()) end()
    })
  })
}
