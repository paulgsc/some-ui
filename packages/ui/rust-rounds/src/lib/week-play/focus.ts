/**
 * A focus said on the week, for the routine to fold in (RR34, #4056): the
 * screen over the brief where the owner says a goal and picks when it is
 * folded in (`lib/focus`'s cadences, C2562).
 *
 * `stepFocus` is the pure step; `focusRuntime` runs it over the ask port.
 * Rules that hold by structure:
 *
 * - **The take is the focus.** It is said on `<week>:FOCUS:<at>`, `at` when
 *   the screen opened, and goes home as soon as it ends (`./said-takes`),
 *   whatever is chosen after; home's record of the week lists it, so
 *   Monday's routine reads every focus said, folded in sooner or not.
 * - **Fold it in asks the routine** for a cadence sooner than Monday: one ask
 *   (`lib/focus`'s `focusAsk`), kept on the phone by the port until home
 *   holds it. Monday needs no ask. A focus left without a cadence is
 *   Monday's.
 * - **Said over the screen** (HS1): the outcome is the state's `notice`.
 */
import type { RustAskBody } from "@some-ui/core-utils"
import { assertNever, createListeners } from "@some-ui/core-utils"

import type { Cadence } from "@rust-rounds/lib/focus"
import { focusAsk } from "@rust-rounds/lib/focus"

import { focusLine } from "./said-takes"

type FocusDraft = {
  readonly week: string
  /** When the screen opened: the focus take's moment, ISO 8601. */
  readonly at: string
  readonly cadence: Cadence | null
}

type FocusState = {
  /** The focus being said, or null while the screen is closed. */
  readonly draft: FocusDraft | null
  /** What the screen says once: the routine asked, Monday's, or not kept. */
  readonly notice: "asked" | "monday" | "notAsked" | null
}

type FocusEvent =
  | { readonly type: "open"; readonly week: string; readonly at: string }
  | { readonly type: "cadence"; readonly cadence: Cadence }
  /**
   * Fold it in at `at` (ISO 8601). The step needs a cadence; that a take of
   * the focus is kept first is the screen's rule (`components/rust-week/focus`
   * holds Fold it in until one is), since the desk is not the step's.
   */
  | { readonly type: "fold"; readonly at: string }
  | { readonly type: "close" }
  /** What keeping the ask came to. */
  | { readonly type: "asked"; readonly kept: boolean }
  | { readonly type: "noticeDismissed" }

type FocusEffect = { readonly type: "ask"; readonly ask: RustAskBody }

type FocusStep = {
  readonly state: FocusState
  readonly effects: ReadonlyArray<FocusEffect>
}

const INITIAL_FOCUS: FocusState = { draft: null, notice: null }

const same = (state: FocusState): FocusStep => ({ state, effects: [] })

/** The pure step (`focusRuntime` runs it). */
export function stepFocus(state: FocusState, event: FocusEvent): FocusStep {
  switch (event.type) {
    case "open": {
      return same({
        draft: { week: event.week, at: event.at, cadence: null },
        notice: null,
      })
    }
    case "cadence": {
      return state.draft === null
        ? same(state)
        : same({ ...state, draft: { ...state.draft, cadence: event.cadence } })
    }
    case "fold": {
      const { draft } = state
      if (draft === null || draft.cadence === null) return same(state)
      const ask = focusAsk(
        focusLine(draft.week, draft.at),
        event.at,
        draft.cadence
      )
      return ask === null
        ? same({ draft: null, notice: "monday" })
        : {
            state: { draft: null, notice: null },
            effects: [{ type: "ask", ask }],
          }
    }
    case "close": {
      return same({ ...state, draft: null })
    }
    case "asked": {
      return same({ ...state, notice: event.kept ? "asked" : "notAsked" })
    }
    case "noticeDismissed": {
      return same({ ...state, notice: null })
    }
    default: {
      return assertNever(event)
    }
  }
}

export type FocusRuntime = {
  readonly getSnapshot: () => FocusState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (event: FocusEvent) => void
  /** Opens the screen on a new focus, said from now. */
  readonly open: () => void
  /** Fold it in, now. */
  readonly fold: () => void
}

/**
 * The focus screen of `week` over `ask`, which keeps an ask on the phone
 * until home holds it and says whether it could; `now` in milliseconds since
 * the epoch.
 */
export function focusRuntime(
  week: string,
  now: () => number,
  ask: (ask: RustAskBody) => boolean
): FocusRuntime {
  let state = INITIAL_FOCUS
  const listeners = createListeners()

  function dispatch(event: FocusEvent): void {
    const next = stepFocus(state, event)
    if (next.state !== state) {
      state = next.state
      listeners.notify()
    }
    for (const effect of next.effects) {
      dispatch({ type: "asked", kept: ask(effect.ask) })
    }
  }

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    dispatch,
    open: () =>
      dispatch({ type: "open", week, at: new Date(now()).toISOString() }),
    fold: () => dispatch({ type: "fold", at: new Date(now()).toISOString() }),
  }
}
