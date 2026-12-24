/**
 * An open screen catches up with the other phone (HS8, #4277): while a
 * screen that shows Clock (the foyer's line among them) or the study sessions
 * (Practice Home among them) is open and in front, this phone holds one
 * socket to its paired home, which says when another phone's write moved
 * their kind (`./moved-machine`); the screen then reads that kind as it does
 * when it opens. The words of a record never come this way, only which
 * routes were written, and a message missed costs nothing but the wait: the
 * screen reads as it opens and as the app comes to the front regardless
 * (`whileOpen`).
 *
 * - **One socket, whatever is open.** Every screen's watch shares it; it
 *   closes as the last goes, in the background, unpaired, and while the link
 *   holds the phone away from home (LA21). Home keeps one a phone too: it
 *   closes an older one as a newer opens (`4409`), and that one stays closed.
 * - **At most one read each `EVERY_MS` for a watch.** The other phone
 *   sending a long backlog is told as it goes, and this phone's requests
 *   share one pace (`./pace`); what moved meanwhile is read once at the end
 *   of the wait. The screen's own reads count too, so a socket opening just
 *   after one reads once more at the end of the wait, not twice at once.
 * - **For a kind a screen shows as it comes in, by one ask.** LeetType's and
 *   Rust Rounds' sittings are read a list and then one by one, at most eight
 *   a read (C2853), and are taken in only
 *   as a session opens or the person next acts (C2851), so their screens read as they open and come to the front, and hold no watch.
 *
 * What it does not carry: what home writes itself (a recording heard, a
 * video made), and a write from a browser. Those show as a screen opens.
 */
import { assertNever } from "@some-ui/core-utils"

import { MOBILE_APP } from "@/lib/build-profile"

import type { KindId } from "./kinds-written"
import type { MovedEffect, MovedEvent } from "./moved-machine"
import { movedStep, PING_TEXT, readMoved } from "./moved-machine"
import type { SocketState } from "./socket-machine"
import { IDLE_SOCKET } from "./socket-machine"
import type { SocketPorts } from "./socket-runtime"
import { createSocket, phoneSocket } from "./socket-runtime"
import { whileOpen } from "./visibility"

/** The least time between two reads one watch is told to make. */
export const EVERY_MS = 5_000

export type MovedPorts = SocketPorts & {
  /** Milliseconds, from any start. */
  now: () => number
  /** The kinds `routes` write; null when it can't say, and any may have moved. */
  kindsOf: (
    routes: ReadonlyArray<string>
  ) => Promise<ReadonlySet<KindId> | null>
}

type Watch = {
  readonly kind: KindId
  readonly read: () => void
  /** When it last read, or began. */
  at: number
  /** Cancels the read waiting for `EVERY_MS` to pass; null with none. */
  waiting: (() => void) | null
}

type Watching = {
  /** The screen's own read, now: what the watch would have asked next waits for it. */
  readonly readNow: () => void
  readonly stop: () => void
}

export type Moved = {
  /** Calls `read` when `kind` may have moved on home, until stopped. */
  readonly watch: (kind: KindId, read: () => void) => Watching
}

export function createMoved(ports: MovedPorts): Moved {
  const watches = new Set<Watch>()
  let state: SocketState = IDLE_SOCKET
  const socket = createSocket(ports, {
    dispatch: (event) => dispatch(event),
    heard: (at, text) =>
      dispatch({ kind: "heard", at, message: readMoved(text) }),
    ping: () => PING_TEXT,
  })

  const read = (watch: Watch): void => {
    watch.waiting?.()
    watch.waiting = null
    watch.at = ports.now()
    watch.read()
  }

  const tell = (kinds: ReadonlySet<KindId> | null): void => {
    for (const watch of watches) {
      if (kinds !== null && !kinds.has(watch.kind)) continue
      if (watch.waiting !== null) continue
      const wait = watch.at + EVERY_MS - ports.now()
      if (wait <= 0) read(watch)
      else watch.waiting = ports.after(wait, () => read(watch))
    }
  }

  function run(effect: MovedEffect): void {
    switch (effect.kind) {
      case "tell": {
        if (effect.routes === "all") tell(null)
        else
          void ports.kindsOf(effect.routes).then(tell, () => {
            tell(null)
          })
        return
      }
      case "read-pairing":
      case "open":
      case "close":
      case "ping":
      case "arm":
      case "disarm":
      case "reached": {
        socket.run(effect)
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  function dispatch(event: MovedEvent): void {
    const next = movedStep(state, event)
    state = next.state
    for (const effect of next.effects) run(effect)
  }

  return {
    watch: (kind, readKind): Watching => {
      const watch: Watch = {
        kind,
        read: readKind,
        at: ports.now(),
        waiting: null,
      }
      watches.add(watch)
      if (watches.size === 1) socket.start()
      return {
        readNow: () => read(watch),
        stop: (): void => {
          watch.waiting?.()
          if (watches.delete(watch) && watches.size === 0) socket.stop()
        },
      }
    },
  }
}

/**
 * The kinds `routes` write, by the kinds' own table, read the first time
 * something moves so its words stay out of the app's first load.
 */
export async function kindsOf(
  routes: ReadonlyArray<string>
): Promise<ReadonlySet<KindId>> {
  const { kindsWrittenBy } = await import("./kinds-written")
  return kindsWrittenBy(routes)
}

function phonePorts(): MovedPorts {
  const socket = phoneSocket("moved.v1")
  return {
    ...socket,
    // Until the link knows the phone is paired there is nothing to open, and
    // the phone's keystore isn't asked: the link says when it is.
    pairing: () =>
      socket.pairingId().kind === "paired"
        ? socket.pairing()
        : Promise.resolve(null),
    now: () => performance.now(),
    kindsOf,
  }
}

let phone: Moved | null = null

/**
 * Runs `refresh` now, each time the app comes back to the front, and when
 * another phone moved `kind` on home, until the returned stop: how a screen
 * that shows a home-owned kind keeps to home's.
 */
export function whileWatched(
  kind: KindId,
  refresh: () => Promise<void>
): () => void {
  // Only the phone pairs with home.
  if (!MOBILE_APP) return whileOpen(refresh)
  phone ??= createMoved(phonePorts())
  const watching = phone.watch(kind, () => void refresh())
  const stop = whileOpen(watching.readNow)
  return () => {
    stop()
    watching.stop()
  }
}
