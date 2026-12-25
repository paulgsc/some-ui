/**
 * What every socket to the paired home owns (LA21 in
 * docs/learner-data-authority.md): the socket (`./live-socket`), its timers
 * and the pairing read, each event numbered with the opening it was made
 * under. A runtime over it (Game day's `./live`, `./moved`) steps its own
 * machine and hands each socket effect to `run`; nothing here decides.
 */
import { assertNever } from "@some-ui/core-utils"
import { onPageVisibility } from "@some-ui/voice-capture"

import { homeLink, pairing as pairingNow } from "./index"
import { livePairing } from "./live-pairing"
import type { LiveProtocol, LiveSocket, LiveSocketEvents } from "./live-socket"
import { openLiveSocket } from "./live-socket"
import type { Pairing } from "./model"
import { awayHeld } from "./model"
import type { SocketEffect, SocketEvent, SocketTimer } from "./socket-machine"

export type SocketPorts = {
  /** The paired home's API base and token, or null when unpaired. */
  pairing: () => Promise<{ base: string; token: string } | null>
  /** Calls `listener` when the pairing, or the hold away from home, may have changed. */
  onLink: (listener: () => void) => () => void
  /** Whether the home link holds the phone away from home now (AW1). */
  held: () => boolean
  /** How often home was heard again after a silence, or a hold ended (the link's `awayReleases`). */
  releases: () => number
  /** Tells the home link home answered the socket (AW1). */
  reached: () => void
  /** The id of the pairing this phone holds now, or null. */
  pairingId: () => Pairing
  open: (url: string, token: string, on: LiveSocketEvents) => LiveSocket
  after: (ms: number, run: () => void) => () => void
  /** Calls `listener` at once with whether the page is hidden, then on each change. */
  onVisibility: (listener: (hidden: boolean) => void) => () => void
}

type SocketRun = {
  /** Runs one of the machine's effects. */
  readonly run: (effect: SocketEffect) => void
  readonly send: (text: string) => void
  /** A first screen watches. */
  readonly start: () => void
  /** The last one went. */
  readonly stop: () => void
}

export function createSocket(
  ports: SocketPorts,
  on: {
    readonly dispatch: (event: SocketEvent) => void
    /** Home said `text` on the socket of opening `at`. */
    readonly heard: (at: number, text: string) => void
    /** What a ping says. */
    readonly ping: () => string
  }
): SocketRun {
  const { dispatch } = on
  let socket: LiveSocket | null = null
  const timers = new Map<SocketTimer, () => void>()
  let unwatchPage: (() => void) | null = null
  let unwatchLink: (() => void) | null = null

  const run = (effect: SocketEffect): void => {
    switch (effect.kind) {
      case "read-pairing": {
        const { at } = effect
        dispatch({ kind: "pairing-read", at, pairingId: ports.pairingId() })
        void ports.pairing().then(
          (pairing) => dispatch({ kind: "paired", at, pairing }),
          () => dispatch({ kind: "pairing-failed", at })
        )
        return
      }
      case "open": {
        const { at } = effect
        try {
          socket = ports.open(effect.url, effect.token, {
            opened: () => dispatch({ kind: "opened", at }),
            message: (text) => on.heard(at, text),
            closed: (code) => dispatch({ kind: "closed", at, code }),
          })
        } catch {
          dispatch({ kind: "open-refused", at })
        }
        return
      }
      case "close": {
        socket?.close()
        socket = null
        return
      }
      case "ping": {
        socket?.send(on.ping())
        return
      }
      case "arm": {
        const { timer, at } = effect
        timers.get(timer)?.()
        timers.set(
          timer,
          ports.after(effect.ms, () => {
            timers.delete(timer)
            dispatch({ kind: "due", at, timer })
          })
        )
        return
      }
      case "disarm": {
        for (const cancel of timers.values()) cancel()
        timers.clear()
        return
      }
      case "reached": {
        ports.reached()
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  return {
    run,
    send: (text) => socket?.send(text),
    start: (): void => {
      // Visibility first, so a page opened in the background opens nothing.
      let releases = ports.releases()
      unwatchLink = ports.onLink(() => {
        dispatch({ kind: "relinked", pairingId: ports.pairingId() })
        dispatch({ kind: "home", held: ports.held() })
        const now = ports.releases()
        if (now > releases) dispatch({ kind: "back" })
        releases = now
      })
      dispatch({ kind: "home", held: ports.held() })
      unwatchPage = ports.onVisibility((hidden) =>
        dispatch({ kind: "visibility", hidden })
      )
      dispatch({ kind: "watch" })
    },
    stop: (): void => {
      unwatchPage?.()
      unwatchLink?.()
      unwatchPage = unwatchLink = null
      dispatch({ kind: "unwatch" })
    },
  }
}

/** This phone's: the home link's pairing and holds, and a socket speaking `protocol`. */
export function phoneSocket(protocol: LiveProtocol): SocketPorts {
  const link = homeLink()
  return {
    pairing: livePairing,
    onLink: link.subscribe,
    held: () => awayHeld(link.getSnapshot(), Date.now()),
    releases: () => link.getSnapshot().awayReleases,
    reached: () => link.answered(),
    pairingId: () => pairingNow(),
    open: (url, token, on) => openLiveSocket(url, token, protocol, on),
    after: (ms, run): (() => void) => {
      const timer = setTimeout(run, ms)
      return () => clearTimeout(timer)
    },
    onVisibility: onPageVisibility,
  }
}
