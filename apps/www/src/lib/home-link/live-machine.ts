/**
 * The game day's live socket as a state machine (GWB4, #2078; LA21 in
 * docs/learner-data-authority.md): the one socket machine
 * (`./socket-machine`), and what Game day says and hears over it. `./live`
 * is the runtime that runs the effects `step` returns; `./live-model` holds
 * the arithmetic. Nothing here touches a handle or a clock: a clock reading
 * arrives in the event that needs it.
 */
import { assertNever } from "@some-ui/core-utils"
import type {
  Feed,
  FeedChoice,
  FeedLink,
  Game,
  HomeMessage,
} from "@some-ui/game-week"

import { clockSample, LIVE_PATH, retryDelayMs, UNREADABLE } from "./live-model"
import type {
  SocketEffect,
  SocketEvent,
  SocketKind,
  SocketPhase,
  SocketState,
  SocketStep,
} from "./socket-machine"
import {
  connect,
  endSocket,
  heardFrom,
  IDLE_SOCKET,
  isStale,
  socketStep,
} from "./socket-machine"

export type LivePhase = SocketPhase

const GAME_DAY: SocketKind = { path: LIVE_PATH, retryMs: retryDelayMs }

export type LiveState = SocketState & {
  readonly link: FeedLink
  /** The week's games: the last home sent, kept while away. */
  readonly games: ReadonlyArray<Game>
  readonly offer: Feed["offer"]
  readonly offsetMs: number | null
  /** The shortest round trip this opening; a longer one moves no offset. */
  readonly bestRoundTrip: number | null
  /** The newest offer's number seen from this pairing. */
  readonly lastSeq: number | null
  /** Whether this opening's last hello told home a `lastSeq`. */
  readonly saidSeq: boolean
  readonly choice: FeedChoice | null
}

export type LiveEvent =
  | SocketEvent
  | { readonly kind: "choose"; readonly choice: FeedChoice }
  | {
      readonly kind: "heard"
      readonly at: number
      readonly message: HomeMessage
      /** The phone's clock when it arrived. */
      readonly now: number
    }

export type LiveEffect =
  | SocketEffect
  | {
      readonly kind: "hello"
      readonly choice: FeedChoice
      readonly lastSeq: number | null
    }
  | { readonly kind: "keep-week"; readonly games: ReadonlyArray<Game> }

export type LiveStep = {
  readonly state: LiveState
  readonly effects: ReadonlyArray<LiveEffect>
}

export function initialLive(games: ReadonlyArray<Game>): LiveState {
  return {
    ...IDLE_SOCKET,
    link: "asking",
    games,
    offer: null,
    offsetMs: null,
    bestRoundTrip: null,
    lastSeq: null,
    saidSeq: false,
    choice: null,
  }
}

/** What the recorder sees of `state`. */
export function feedOf(state: LiveState): Feed {
  return {
    games: state.games,
    offer: state.offer,
    link: state.link,
    offsetMs: state.offsetMs,
  }
}

const done = (
  state: LiveState,
  effects: ReadonlyArray<LiveEffect> = []
): LiveStep => ({ state, effects })

/** The socket's step, with what it showed dropped when an opening ended. */
function after({ state, effects, ended }: SocketStep<LiveState>): LiveStep {
  if (ended === null) return { state, effects }
  return {
    state: {
      ...state,
      offer: null,
      bestRoundTrip: null,
      saidSeq: false,
      link: ended,
    },
    effects,
  }
}

function hello(state: LiveState): LiveStep {
  if (state.phase !== "open" || state.choice === null) return done(state)
  return done({ ...state, saidSeq: state.lastSeq !== null }, [
    { kind: "hello", choice: state.choice, lastSeq: state.lastSeq },
  ])
}

function heard(state: LiveState, message: HomeMessage, now: number): LiveStep {
  const quiet = heardFrom(state)
  switch (message.kind) {
    case "offer": {
      if (state.lastSeq !== null && message.seq <= state.lastSeq)
        return done(state, [quiet])
      return done(
        {
          ...state,
          lastSeq: message.seq,
          games: message.games,
          offer: message.following ? message.offer : null,
          link: message.following ? "live" : "not-following",
          attempt: 0,
        },
        // A home following no games sends none: the week kept stays.
        message.following
          ? [quiet, { kind: "keep-week", games: message.games }]
          : [quiet]
      )
    }
    case "pong": {
      const sample = clockSample(message.phoneAt, message.homeAt, now)
      if (
        sample === null ||
        (state.bestRoundTrip !== null &&
          sample.roundTripMs > state.bestRoundTrip)
      )
        return done(state, [quiet])
      return done(
        {
          ...state,
          bestRoundTrip: sample.roundTripMs,
          offsetMs: sample.offsetMs,
        },
        [quiet]
      )
    }
    case "version": {
      return after(endSocket(state, "update"))
    }
    case "unreadable": {
      // One frame this build does not read changes nothing shown.
      return done(state, [quiet])
    }
    default: {
      return assertNever(message)
    }
  }
}

export function step(state: LiveState, event: LiveEvent): LiveStep {
  if (isStale(state, event)) return done(state)
  switch (event.kind) {
    case "choose": {
      return hello({ ...state, choice: event.choice })
    }
    case "heard": {
      return heard(state, event.message, event.now)
    }
    case "closed": {
      // Home could not have sent the `lastSeq` this phone told it (the phone
      // kept one across a home whose clock or counter moved): forget it and
      // say hello again without one, at once.
      if (event.code === UNREADABLE && state.saidSeq)
        return after(connect(endSocket({ ...state, lastSeq: null }, "asking")))
      return after(socketStep(state, event, GAME_DAY))
    }
    case "relinked": {
      const next = socketStep(state, event, GAME_DAY)
      // Another home numbers its offers its own way.
      return after(
        next.ended === null
          ? next
          : { ...next, state: { ...next.state, lastSeq: null } }
      )
    }
    case "opened": {
      const next = after(socketStep(state, event, GAME_DAY))
      const said = hello(next.state)
      return done(
        said.state,
        // The pull comes first, before the clocks are checked.
        next.effects.flatMap((effect) =>
          effect.kind === "reached" ? [effect, ...said.effects] : [effect]
        )
      )
    }
    case "watch":
    case "unwatch":
    case "visibility":
    case "home":
    case "back":
    case "pairing-read":
    case "paired":
    case "pairing-failed":
    case "open-refused":
    case "due": {
      return after(socketStep(state, event, GAME_DAY))
    }
    default: {
      return assertNever(event)
    }
  }
}
