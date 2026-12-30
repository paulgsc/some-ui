/**
 * An open screen catches up with the other phone (HS8, #4277): while a
 * screen that shows Clock (the foyer's line among them) or the study sessions
 * (Practice Home among them) is open and in front, this phone holds one
 * socket to its paired home, which says when another phone's write moved
 * their kind (`./moved-machine`); the screen then reads that kind as it does
 * when it opens. The words of a record never come this way, only which
 * routes were written, and a message missed costs nothing but the wait: the
 * screen reads as it opens and as the app comes to the front, but not moments
 * after a whole read (`./freshness`, #4572). It then reads
 * once more by itself as that read stops answering.
 *
 * - **One socket, whatever is open.** Every screen's watch shares it; it
 *   closes as the last goes, in the background, unpaired, and while the link
 *   holds the phone away from home (LA21). Home keeps one a phone too: it
 *   closes an older one as a newer opens (`4409`), and that one stays closed.
 * - **At most one read each `EVERY_MS` for a watch.** The other phone
 *   sending a long backlog is told as it goes, and this phone's requests
 *   share one pace (`./pace`); what moved meanwhile is read once at the end
 *   of the wait. The screen's own reads count too, so a socket opening just
 *   after one reads once more at the end of the wait, not twice at once; but
 *   a kind already told of as moved is read at its time all the same.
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

import type { HomeCopy } from "./home-copy"
import type { KindId } from "./kinds-written"
import type { MovedEffect, MovedEvent } from "./moved-machine"
import { movedStep, PING_TEXT, readMoved } from "./moved-machine"
import type { SocketState } from "./socket-machine"
import { IDLE_SOCKET } from "./socket-machine"
import type { SocketPorts } from "./socket-runtime"
import { createSocket, phoneSocket } from "./socket-runtime"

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
  /** How much longer its last read answers for it (`./freshness`). */
  readonly freshFor: () => number
  /** When it last read, or began. */
  at: number
  /** The read waiting its time, and when that is; null with none. */
  waiting: {
    readonly due: number
    readonly cancel: () => void
    /** The kind has moved, or may have since the read then out was asked: no read since stands for this one. */
    hasMoved: boolean
  } | null
}

type Watching = {
  /** The screen reads by itself now, so what the watch would ask next waits for that. */
  readonly noted: () => void
  readonly stop: () => void
}

export type Moved = {
  /** Calls `read` when `kind` may have moved on home, until stopped. */
  readonly watch: (
    kind: KindId,
    read: () => void,
    freshFor?: () => number
  ) => Watching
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
    watch.waiting?.cancel()
    watch.waiting = null
    watch.at = ports.now()
    watch.read()
  }

  /** Its wait is over: read, unless one asked and ended meanwhile already gives what moved. */
  const readWaited = (watch: Watch): void => {
    const hasMoved = watch.waiting?.hasMoved ?? true
    watch.waiting = null
    // More than a clock's rounding: another read ended meanwhile.
    if (hasMoved || watch.freshFor() <= EVERY_MS) read(watch)
  }
  /**
   * `hasOpened`: the socket opened, so something may have moved while it was
   * closed. Coming back again and again opens it each time, so what was read
   * moments ago waits until that read has stopped answering and its screen has
   * had its own look (`./freshness`, #4572): read then unless that was whole.
   */
  const tell = (kinds: ReadonlySet<KindId> | null, hasOpened = false): void => {
    const now = ports.now()
    for (const watch of watches) {
      // None whole lately: one still out may have been asked before what moved.
      const hasMoved = !hasOpened || watch.freshFor() === 0
      if (kinds !== null && !kinds.has(watch.kind)) continue
      const due = Math.max(
        watch.at + EVERY_MS,
        // Past the screen's own late read (`./freshness`), which it leaves to go.
        hasOpened && watch.freshFor() > 0
          ? now + watch.freshFor() + EVERY_MS
          : 0
      )
      if (watch.waiting !== null && watch.waiting.due <= due) {
        watch.waiting.hasMoved ||= hasMoved
        continue
      }
      watch.waiting?.cancel()
      watch.waiting = null
      if (due <= now) read(watch)
      else
        watch.waiting = {
          due,
          cancel: ports.after(due - now, () => readWaited(watch)),
          hasMoved,
        }
    }
  }

  function run(effect: MovedEffect): void {
    switch (effect.kind) {
      case "tell": {
        if (effect.routes === "all") tell(null, true)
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
    watch: (kind, readKind, freshFor = (): number => 0): Watching => {
      const watch: Watch = {
        kind,
        read: readKind,
        freshFor,
        at: ports.now(),
        waiting: null,
      }
      watches.add(watch)
      if (watches.size === 1) socket.start()
      return {
        noted: (): void => {
          watch.at = ports.now()
        },
        stop: (): void => {
          watch.waiting?.cancel()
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
 * Reads `copy` now, each time the app comes back to the front unless it was
 * read moments ago, and when another phone moved `kind` on home, until the
 * returned stop: how a screen that shows a home-owned kind keeps to home's.
 */
export function whileWatched(
  kind: KindId,
  copy: Pick<HomeCopy, "refresh" | "watch" | "freshFor">
): () => void {
  // Only the phone pairs with home.
  if (!MOBILE_APP) return copy.watch()
  phone ??= createMoved(phonePorts())
  const watching = phone.watch(kind, () => void copy.refresh(), copy.freshFor)
  const stop = copy.watch(watching.noted)
  return () => {
    stop()
    watching.stop()
  }
}
