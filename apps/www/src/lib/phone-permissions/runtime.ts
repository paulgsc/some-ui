/**
 * Settings › Permissions' runtime (#3908): runs `./model`'s effects over a
 * `PermissionsPort` and re-reads every time the app comes back to the front
 * (the person may have just turned one on in Android's settings). The page
 * reads `snapshot` and dispatches taps; it holds nothing itself.
 * Each wait on Android hangs on its own `AbortController`, which the model's
 * `abandon` aborts; an answer to an aborted wait is never stepped (CBT1).
 */
import { assertNever, createListeners } from "@some-ui/core-utils"

import type {
  AskAnswer,
  PermissionsEffect,
  PermissionsEvent,
  PermissionsState,
  ReadKey,
  Reading,
} from "./model"
import { INITIAL, readKeyOf, step, SWITCHABLE } from "./model"
import type { PhoneAsk, PhoneScreen } from "./table"

export type PortResult<T> =
  | { readonly kind: "ok"; readonly value: T }
  /** This build has no way to read or change them. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed" }

/** One read: each key's reading, in order, and the phone's name. */
export type PhoneReading = {
  readonly readings: ReadonlyArray<Reading>
  readonly phone: string
}

/** The native side, each call already through `callForeign`. Never throws. */
export type PermissionsPort = {
  readonly read: (
    keys: ReadonlyArray<ReadKey>
  ) => Promise<PortResult<PhoneReading>>
  /** `signal` lets go of the wait: the answer is then `failed`, and nobody reads it. */
  readonly ask: (
    ask: PhoneAsk,
    signal?: AbortSignal
  ) => Promise<PortResult<AskAnswer>>
  readonly open: (
    screen: PhoneScreen,
    signal?: AbortSignal
  ) => Promise<PortResult<null>>
}

export type PermissionsRuntime = {
  readonly snapshot: () => PermissionsState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (event: PermissionsEvent) => void
  /** Reads now and on every return to the front; returns the stop. */
  readonly start: () => () => void
}

export function createPermissionsRuntime(
  port: PermissionsPort,
  doc: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  > = document
): PermissionsRuntime {
  let state = INITIAL
  const listeners = createListeners()
  /** The wait on Android under way, if any. */
  let waiting: AbortController | null = null

  /** A fresh wait, letting go of any before it. */
  const begin = (): AbortSignal => {
    waiting?.abort()
    waiting = new AbortController()
    return waiting.signal
  }

  // Answers that land after the page closed still settle the shared state,
  // so a row asked for just before leaving is never left busy.
  const dispatch = (event: PermissionsEvent): void => {
    const next = step(state, event)
    if (next.state !== state) {
      state = next.state
      listeners.notify()
    }
    for (const effect of next.effects) void run(effect)
  }

  const run = async (effect: PermissionsEffect): Promise<void> => {
    switch (effect.kind) {
      case "read": {
        const result = await port.read(SWITCHABLE.map(readKeyOf))
        if (result.kind === "unavailable") {
          dispatch({ type: "unavailable" })
        } else if (
          result.kind === "failed" ||
          result.value.readings.length !== SWITCHABLE.length
        ) {
          dispatch({ type: "read-failed", generation: effect.generation })
        } else {
          const { readings, phone } = result.value
          dispatch({
            type: "read-done",
            generation: effect.generation,
            phone,
            readings: Object.fromEntries(
              SWITCHABLE.map((id, index) => [id, readings[index] ?? "unknown"])
            ),
          })
        }
        return
      }
      case "ask": {
        const signal = begin()
        const result = await port.ask(effect.ask, signal)
        if (signal.aborted) return
        if (result.kind === "unavailable") dispatch({ type: "unavailable" })
        else if (result.kind === "failed") {
          dispatch({ type: "turn-on-failed", id: effect.id })
        } else {
          dispatch({ type: "asked", id: effect.id, answer: result.value })
        }
        return
      }
      case "open": {
        const signal = begin()
        const result = await port.open(effect.screen, signal)
        if (signal.aborted) return
        if (result.kind === "unavailable") dispatch({ type: "unavailable" })
        else if (result.kind === "failed") {
          dispatch({ type: "turn-on-failed", id: effect.id })
        } else dispatch({ type: "opened", id: effect.id })
        return
      }
      case "abandon": {
        waiting?.abort()
        waiting = null
        return
      }
      default: {
        return assertNever(effect)
      }
    }
  }

  const start = (): (() => void) => {
    const changed = (): void => {
      if (doc.visibilityState === "visible") dispatch({ type: "read" })
    }
    doc.addEventListener("visibilitychange", changed)
    dispatch({ type: "read" })
    return () => doc.removeEventListener("visibilitychange", changed)
  }

  return {
    snapshot: () => state,
    subscribe: listeners.add,
    dispatch,
    start,
  }
}
