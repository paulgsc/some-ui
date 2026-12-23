import { reportNotKept } from "@some-ui/intent-kit"

import type { Stop, StopEffect, StopEvent, StopState } from "@/lib/session-stop"
import {
  GLANCE_MS,
  isStopKept,
  latestStop,
  step,
  storeEffect,
} from "@/lib/session-stop"

/** The playback a stop pauses and picks up, behind a port. */
export type Playback = {
  /** Where it is, or null when nothing is playing or paused. */
  position: () =>
    | (Pick<Stop, "elapsedMs" | "plannedMs" | "scene"> & { playing: boolean })
    | null
  pause: () => void
  resume: () => void
  start: () => void
  /** Starts again `elapsedMs` in, with the plan back at `plannedMs`. */
  restart: (elapsedMs: number, plannedMs: number) => void
  end: () => void
}

export type StopRuntime = {
  getState: () => StopState
  subscribe: (listener: () => void) => () => void
  /**
   * The player takes the session over: from here its stops are kept. Never
   * for a finished one played again, which has nothing to pick up (C2823).
   * `afresh`: from its start, whatever stop it had before.
   */
  begin: (afresh?: boolean) => void
  /** Whether `begin` ran. */
  begun: () => boolean
  tap: () => void
  pickUp: () => void
  done: () => void
  /**
   * A minute clock, and leaving and coming back. On both surfaces the
   * returned cleanup (the player unmounting, by Back or a link) and the page
   * going away (`pagehide`: a tab closed, a reload, the app torn down) leave,
   * and the page shown again from the browser's cache comes back. On the
   * phone the app hidden and shown does too; a hidden desktop tab is a
   * normal way to work, so it is not a stop.
   */
  connect: (surface: Surface) => () => void
}

/** Which build the player runs in: `hasAudience("apk")`, read by the caller. */
export type Surface = "phone" | "desktop"

/**
 * One player mount's stop: runs `step` and its effects, owns the clock.
 * `sessionCreatedAt` names the session beside its id (`SessionMatch`).
 */
export function createStopRuntime(
  sessionId: string,
  playback: Playback,
  now: () => Date = () => new Date(),
  sessionCreatedAt?: string
): StopRuntime {
  let state: StopState = { kind: "none" }
  // Whether this mount took the session over: a finished one never does.
  let begun = false
  // When a session not taken over was paused by the app being hidden.
  let hiddenAt: number | null = null
  const listeners = new Set<() => void>()

  const run = (effect: StopEffect): void => {
    if (effect.kind === "restart")
      playback.restart(effect.elapsedMs, effect.plannedMs)
    else if (effect.kind === "pause") playback.pause()
    else if (effect.kind === "resume") playback.resume()
    else if (effect.kind === "start") playback.start()
    else if (effect.kind === "end") playback.end()
    else
      storeEffect(
        effect,
        sessionCreatedAt === undefined ? {} : { sessionCreatedAt }
      )
  }

  const dispatch = (event: StopEvent): void => {
    const [next, effects] = step(state, event)
    effects.forEach(run)
    if (next === state) return
    state = next
    listeners.forEach((listener) => listener())
  }

  const here = (type: "tap" | "hidden"): StopEvent => {
    const position = playback.position()
    if (position === null) return { type, stop: null, playing: false }
    const { playing, ...at } = position
    const stop: Stop = {
      sessionId,
      stoppedAt: now().toISOString(),
      ...at,
      via: "tap",
      reason: null,
      reasonFrom: null,
      outcome: "open",
      settledAt: null,
    }
    return { type, stop, playing }
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    begin: (afresh = false): void => {
      begun = true
      dispatch({
        type: "begin",
        sessionId,
        latest: afresh ? null : latestStop(sessionId),
        now: now(),
      })
    },
    begun: () => begun,
    tap: (): void => {
      if (begun) dispatch(here("tap"))
    },
    pickUp: () => dispatch({ type: "pickUp", now: now() }),
    done: () => dispatch({ type: "done", now: now() }),
    connect: (surface) => {
      const back = (): void => {
        if (begun) {
          dispatch({ type: "visible", now: now() })
          return
        }
        // No stop was kept: after a glance it plays on, and otherwise waits
        // where it was, paused.
        const away = hiddenAt === null ? null : now().getTime() - hiddenAt
        hiddenAt = null
        if (away !== null && away < GLANCE_MS) playback.resume()
      }
      // The player gone for good keeps a stop only once `begin` ran: not for
      // a finished session played again, nor in StrictMode's first cleanup,
      // which precedes it. Either way the app-wide orchestrator pauses, or it
      // plays on unseen.
      const leave = (): void => {
        if (begun) {
          dispatch(here("hidden"))
          return
        }
        if (playback.position()?.playing === true) hiddenAt = now().getTime()
        playback.pause()
      }
      const onVisibility = (): void =>
        document.visibilityState === "hidden" ? leave() : back()
      const onPageShow = (event: PageTransitionEvent): void => {
        if (event.persisted) back()
      }
      if (surface === "phone") {
        document.addEventListener("visibilitychange", onVisibility)
      }
      window.addEventListener("pagehide", leave)
      window.addEventListener("pageshow", onPageShow)
      const clock = setInterval(
        () => dispatch({ type: "tick", now: now() }),
        60_000
      )
      return () => {
        document.removeEventListener("visibilitychange", onVisibility)
        window.removeEventListener("pagehide", leave)
        window.removeEventListener("pageshow", onPageShow)
        clearInterval(clock)
        leave()
        // A tap's dialog said it; whoever left has none to read, or may not
        // have seen the one that opened while the app was hidden.
        if (
          state.kind === "open" &&
          state.stop.via === "left" &&
          !isStopKept(state.stop)
        )
          reportNotKept("stopLeft")
      }
    },
  }
}
