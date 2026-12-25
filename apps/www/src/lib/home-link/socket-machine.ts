/**
 * A socket to the paired home as a state machine (LA21 in
 * docs/learner-data-authority.md): when one is opened, how it is known to be
 * alive, and when to try again. Game day's (`./live-machine`) and the watch
 * for what moved on home (`./moved`) are each this machine with messages of
 * their own; `./socket-runtime` owns the socket, the timers and the pairing
 * read, and runs the effects `socketStep` returns.
 *
 * An opening is numbered (`opening`), and every event from a socket, a timer
 * or the pairing read carries the number it was made under: one from an
 * earlier opening is stale and changes nothing.
 */
import { assertNever } from "@some-ui/core-utils"

import type { SocketLink } from "./live-model"
import { linkAfterClose, liveUrl, triesAgain } from "./live-model"
import type { Pairing } from "./model"
import { READING, samePairing } from "./model"

/** How often the phone says it is there, which also keeps the socket warm. */
export const PING_MS = 15_000

/** Nothing from home for this long: the socket is gone, whatever it says. */
export const QUIET_MS = 40_000

/**
 * A socket not open this long after asking for it is out of reach: off the
 * home network a handshake can hang until the system gives up.
 */
export const OPEN_MS = 10_000

/**
 * Where the socket is: `idle` with none, `pairing` while the pairing is read,
 * `connecting` once a socket is made, `open` once home accepted it.
 */
export type SocketPhase = "idle" | "pairing" | "connecting" | "open"

export type SocketState = {
  readonly phase: SocketPhase
  /** This opening's number; an event made under another is stale. */
  readonly opening: number
  /** Whether a screen watches. */
  readonly watched: boolean
  /** Whether the app is in the background. */
  readonly hidden: boolean
  /** Tries since home last answered, for the wait before the next. */
  readonly attempt: number
  /** The pairing the current opening was made under. */
  readonly pairedAs: Pairing
  /**
   * The home link holds what the phone starts on its own, away from home
   * (AW1, `./away`): no socket is asked for until the hold ends.
   */
  readonly held: boolean
  /** Whether the next try waits on `retryMs`: home being heard again ends that wait. */
  readonly waiting: boolean
}

export const IDLE_SOCKET: SocketState = {
  phase: "idle",
  opening: 0,
  watched: false,
  hidden: false,
  attempt: 0,
  pairedAs: READING,
  held: false,
  waiting: false,
}

/** What makes one socket another: where home serves it, and how long it waits to try again. */
export type SocketKind = {
  readonly path: string
  readonly retryMs: (attempt: number) => number
  /**
   * The code home closes with when this phone opened a newer one: opened
   * again at once, each would close the other in turn. Absent where home
   * lets a phone hold several.
   */
  readonly replaced?: number
}

export type SocketTimer = "quiet" | "ping" | "retry"

export type SocketEvent =
  | { readonly kind: "watch" }
  | { readonly kind: "unwatch" }
  | { readonly kind: "visibility"; readonly hidden: boolean }
  | { readonly kind: "relinked"; readonly pairingId: Pairing }
  /** The home link's hold away from home began or ended (AW1). */
  | { readonly kind: "home"; readonly held: boolean }
  /** Home was heard again after a silence, by whatever asked it (`awayReleases`). */
  | { readonly kind: "back" }
  | {
      readonly kind: "pairing-read"
      readonly at: number
      readonly pairingId: Pairing
    }
  | {
      readonly kind: "paired"
      readonly at: number
      readonly pairing: { readonly base: string; readonly token: string } | null
    }
  | { readonly kind: "pairing-failed"; readonly at: number }
  | { readonly kind: "open-refused"; readonly at: number }
  | { readonly kind: "opened"; readonly at: number }
  | { readonly kind: "closed"; readonly at: number; readonly code: number }
  | { readonly kind: "due"; readonly at: number; readonly timer: SocketTimer }

export type SocketEffect =
  /** Read the pairing, then say `pairing-read` and `paired` under `at`. */
  | { readonly kind: "read-pairing"; readonly at: number }
  | {
      readonly kind: "open"
      readonly at: number
      readonly url: string
      readonly token: string
    }
  | { readonly kind: "close" }
  | { readonly kind: "ping" }
  | {
      readonly kind: "arm"
      readonly timer: SocketTimer
      readonly ms: number
      readonly at: number
    }
  | { readonly kind: "disarm" }
  /** Tell the home link home answered (AW1): a socket opened. */
  | { readonly kind: "reached" }

export type SocketStep<S> = {
  readonly state: S
  readonly effects: ReadonlyArray<SocketEffect>
  /** Where the phone stands now that an opening ended; null when none did. */
  readonly ended: SocketLink | null
}

const done = <S>(
  state: S,
  effects: ReadonlyArray<SocketEffect> = []
): SocketStep<S> => ({ state, effects, ended: null })

/** Ends the socket, leaving the phone at `link`. */
export function endSocket<S extends SocketState>(
  state: S,
  link: SocketLink
): SocketStep<S> {
  const closing =
    state.phase === "connecting" || state.phase === "open"
      ? [{ kind: "close" } as const]
      : []
  return {
    state: {
      ...state,
      phase: "idle",
      opening: state.opening + 1,
      waiting: false,
    },
    effects: [...closing, { kind: "disarm" }],
    ended: link,
  }
}

/**
 * Opens a socket, if a screen watches in front, none is open and the home
 * link does not hold the phone away (AW1).
 */
export function connect<S extends SocketState>(
  previous: SocketStep<S>
): SocketStep<S> {
  const { state } = previous
  if (state.phase !== "idle" || state.hidden || !state.watched || state.held)
    return previous
  const at = state.opening + 1
  return {
    ...previous,
    state: { ...state, phase: "pairing", opening: at, waiting: false },
    effects: [
      ...previous.effects,
      { kind: "arm", timer: "quiet", ms: OPEN_MS, at },
      { kind: "read-pairing", at },
    ],
  }
}

/** Home said something this opening: it is there for `QUIET_MS` more. */
export const heardFrom = (state: SocketState): SocketEffect => ({
  kind: "arm",
  timer: "quiet",
  ms: QUIET_MS,
  at: state.opening,
})

/**
 * The socket is gone with `code`: say where that leaves the phone. While the
 * home link holds the phone away from home (AW1), the next try waits for the
 * hold to end (`home`) rather than `retryMs`. A socket that never opened
 * starts no stretch itself: a refused handshake looks the same as silence,
 * and home may still answer every request.
 */
function closed<S extends SocketState>(
  state: S,
  code: number,
  kind: SocketKind
): SocketStep<S> {
  // Another opens as the app comes to the front, a hold ends, the pairing
  // changes, or a screen watches after none did.
  if (code === kind.replaced) return endSocket(state, "asking")
  const link = linkAfterClose(code)
  const ended = endSocket(state, link)
  if (!triesAgain(link) || state.hidden || !state.watched || state.held)
    return ended
  return {
    ...ended,
    state: { ...ended.state, attempt: state.attempt + 1, waiting: true },
    effects: [
      ...ended.effects,
      {
        kind: "arm",
        timer: "retry",
        ms: kind.retryMs(state.attempt),
        at: ended.state.opening,
      },
    ],
  }
}

/** Whether `event` was made under an opening other than the current one. */
export const isStale = (
  state: SocketState,
  event: { readonly kind: string; readonly at?: number }
): boolean => event.at !== undefined && event.at !== state.opening

export function socketStep<S extends SocketState>(
  state: S,
  event: SocketEvent,
  kind: SocketKind
): SocketStep<S> {
  if (isStale(state, event)) return done(state)
  switch (event.kind) {
    case "watch": {
      return connect(done({ ...state, watched: true }))
    }
    case "unwatch": {
      return endSocket({ ...state, watched: false }, "asking")
    }
    case "visibility": {
      return event.hidden
        ? endSocket({ ...state, hidden: true }, "asking")
        : connect(done({ ...state, hidden: false }))
    }
    case "home": {
      if (event.held === state.held) return done(state)
      return event.held
        ? done({ ...state, held: true })
        : connect(done({ ...state, held: false }))
    }
    case "back": {
      return state.waiting ? connect(done(state)) : done(state)
    }
    case "relinked": {
      if (samePairing(event.pairingId, state.pairedAs)) return done(state)
      return connect(endSocket({ ...state, attempt: 0 }, "asking"))
    }
    case "pairing-read": {
      return done({ ...state, pairedAs: event.pairingId })
    }
    case "paired": {
      if (state.phase !== "pairing") return done(state)
      const url =
        event.pairing === null ? null : liveUrl(event.pairing.base, kind.path)
      if (event.pairing === null || url === null)
        return endSocket(state, "unpaired")
      return done({ ...state, phase: "connecting" }, [
        { kind: "open", at: event.at, url, token: event.pairing.token },
      ])
    }
    case "pairing-failed":
    case "open-refused": {
      return closed(state, 1006, kind)
    }
    case "opened": {
      if (state.phase !== "connecting") return done(state)
      return done({ ...state, phase: "open" }, [
        heardFrom(state),
        { kind: "reached" },
        { kind: "ping" },
        { kind: "arm", timer: "ping", ms: PING_MS, at: event.at },
      ])
    }
    case "closed": {
      return closed(state, event.code, kind)
    }
    case "due": {
      switch (event.timer) {
        case "quiet": {
          return closed(state, 1006, kind)
        }
        case "ping": {
          return state.phase === "open"
            ? done(state, [
                { kind: "ping" },
                { kind: "arm", timer: "ping", ms: PING_MS, at: event.at },
              ])
            : done(state)
        }
        case "retry": {
          return connect(done(state))
        }
        default: {
          return assertNever(event.timer)
        }
      }
    }
    default: {
      return assertNever(event)
    }
  }
}
