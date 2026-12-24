/**
 * The watch for what moved on home as a state machine (HS8, #4277; LA21 in
 * docs/learner-data-authority.md): the one socket machine
 * (`./socket-machine`), and what home says over this one (paulgsc/server
 * `GET /ws/moved`): the write routes another phone's writes went by, never a
 * record's id or contents. `./moved` is the runtime.
 *
 * A phone hears nothing of what moved while its socket was closed, so each
 * opening tells every screen to read (`"all"`).
 */
import { assertNever, isRecord, jsonOf } from "@some-ui/core-utils"

import type {
  SocketEffect,
  SocketEvent,
  SocketKind,
  SocketState,
} from "./socket-machine"
import { endSocket, heardFrom, isStale, socketStep } from "./socket-machine"

/** The one version of the messages this build speaks. */
const MOVED_VERSION = 1

/** The longest wait before another try: a home too old to serve the watch refuses each one. */
const SLOWEST_RETRY_MS = 5 * 60_000

const MOVED: SocketKind = {
  path: "/ws/moved",
  replaced: 4409,
  // 1 s, doubling. The link tells the machine when home is back (AW1).
  retryMs: (attempt) =>
    Math.min(SLOWEST_RETRY_MS, 1_000 * 2 ** Math.min(attempt, 9)),
}

/** What home sent, as read. */
export type MovedMessage =
  | { readonly kind: "moved"; readonly routes: ReadonlyArray<string> }
  | { readonly kind: "pong" }
  /** Another version of the messages: this build cannot read it. */
  | { readonly kind: "version" }
  | { readonly kind: "unreadable" }

export function readMoved(text: string): MovedMessage {
  const said = jsonOf(text)
  if (!isRecord(said)) return { kind: "unreadable" }
  if (typeof said.v === "number" && said.v !== MOVED_VERSION)
    return { kind: "version" }
  if (said.type === "pong") return { kind: "pong" }
  return said.type === "moved" && Array.isArray(said.routes)
    ? {
        kind: "moved",
        routes: said.routes.filter(
          (route): route is string => typeof route === "string"
        ),
      }
    : { kind: "unreadable" }
}

export const PING_TEXT = JSON.stringify({ type: "ping", v: MOVED_VERSION })

export type MovedEvent =
  | SocketEvent
  | {
      readonly kind: "heard"
      readonly at: number
      readonly message: MovedMessage
    }

export type MovedEffect =
  | SocketEffect
  /** Tell the screens what moved: these routes' kinds, or anything may have. */
  | { readonly kind: "tell"; readonly routes: ReadonlyArray<string> | "all" }

export type MovedStep = {
  readonly state: SocketState
  readonly effects: ReadonlyArray<MovedEffect>
}

export function movedStep(state: SocketState, event: MovedEvent): MovedStep {
  if (event.kind !== "heard") {
    const next = socketStep(state, event, MOVED)
    const hasOpened = state.phase !== "open" && next.state.phase === "open"
    return hasOpened
      ? {
          state: next.state,
          effects: [...next.effects, { kind: "tell", routes: "all" }],
        }
      : next
  }
  if (isStale(state, event)) return { state, effects: [] }
  const { message } = event
  switch (message.kind) {
    case "moved": {
      return {
        state: { ...state, attempt: 0 },
        effects: [heardFrom(state), { kind: "tell", routes: message.routes }],
      }
    }
    case "pong": {
      return { state: { ...state, attempt: 0 }, effects: [heardFrom(state)] }
    }
    case "version": {
      return endSocket(state, "update")
    }
    case "unreadable": {
      return { state, effects: [heardFrom(state)] }
    }
    default: {
      return assertNever(message)
    }
  }
}
