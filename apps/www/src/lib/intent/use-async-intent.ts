/**
 * `useIntent`'s counterpart for flows that are not TanStack mutations
 * (`study-nudge-section.tsx`'s permission-plus-subscription chain and its
 * test notification).
 *
 * Same doctrine as `useIntent`: no per-call `onSuccess`/`onError`, the same
 * `dispatchingRef` guard, the same double-terminal case. Over local state, so
 * the guard clears the instant the promise settles. It adds a `working` state
 * to disable the control and a `failed` backstop; the wrappers it calls
 * already degrade to named outcomes rather than throwing.
 *
 * The way out (C2456, WT1): `fn` is handed an `AbortSignal`, and `letGo`
 * abandons the intent under way. The signal aborts, the intent returns to
 * idle at once, and whatever the abandoned call settles with later, a
 * failure included, is stale: it is never shown or reported. What the call
 * had already done is the callee's to settle and say (`home-link`'s pairing
 * reads back what the phone kept). Only `letGo` makes a result stale, so a
 * call site that never offers it behaves as before.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  Intent,
  IntentError,
  IntentPresentation,
} from "@some-ui/intent-kit"
import {
  assertNever,
  failed,
  idle,
  succeeded,
  working,
} from "@some-ui/intent-kit"

import { mapFileHostError } from "./errors"
import { useReportShownFailure } from "./report"

export type UseAsyncIntentOptions = {
  /** Required, not defaulted - see `use-intent.ts`'s identical field. */
  presentation: IntentPresentation
  mapError?: (error: unknown) => IntentError
}

export type UseAsyncIntentResult<TVariables, TData> = {
  readonly state: Intent<TData>
  readonly presentation: IntentPresentation
  readonly start: (variables: TVariables) => void
  readonly reset: () => void
  /**
   * Stops waiting on the call under way: aborts its signal and returns to
   * idle, and its late result is dropped. Does nothing unless working.
   */
  readonly letGo: () => void
  /** Counts `start`/`retry` calls; see `use-intent.ts`'s identical field. */
  readonly attempt: number
}

type LocalState<TVariables, TData> =
  | { status: "idle" }
  | { status: "working" }
  | { status: "succeeded"; value: TData }
  | { status: "failed"; error: unknown; variables: TVariables }

/**
 * Wraps a bare `(variables: TVariables) => Promise<TData>`. `fn` is read
 * through a ref kept current by an effect (as `useIntentEffect` does), so
 * `start`/`retry` call the latest closure without being recreated, and see a
 * prop that changed between render and click.
 */
export function useAsyncIntent<TVariables, TData>(
  fn: (variables: TVariables, signal: AbortSignal) => Promise<TData>,
  options: UseAsyncIntentOptions
): UseAsyncIntentResult<TVariables, TData> {
  const mapError = options.mapError ?? mapFileHostError
  const [local, setLocal] = useState<LocalState<TVariables, TData>>({
    status: "idle",
  })
  const [attempt, setAttempt] = useState(0)

  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })

  // `use-intent.ts`'s "Thundering-herd guard", cleared when the promise
  // settles since there is no mutation status here.
  const dispatchingRef = useRef(false)
  // The call under way's abort, and the generation only `letGo` moves: a
  // result from an older generation was let go, and is dropped.
  const abortRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)

  const run = useCallback((variables: TVariables): void => {
    if (dispatchingRef.current) return
    dispatchingRef.current = true
    setAttempt((n) => n + 1)
    setLocal({ status: "working" })
    const controller = new AbortController()
    abortRef.current = controller
    const generation = generationRef.current
    const settle = (next: LocalState<TVariables, TData>): void => {
      if (generation !== generationRef.current) return
      dispatchingRef.current = false
      if (abortRef.current === controller) abortRef.current = null
      setLocal(next)
    }
    fnRef.current(variables, controller.signal).then(
      (value) => settle({ status: "succeeded", value }),
      (error: unknown) => settle({ status: "failed", error, variables })
    )
  }, [])

  const letGo = useCallback((): void => {
    const controller = abortRef.current
    if (controller === null) return
    abortRef.current = null
    generationRef.current += 1
    dispatchingRef.current = false
    setLocal({ status: "idle" })
    controller.abort()
  }, [])

  const retry = useCallback((): void => {
    if (local.status !== "failed") return
    run(local.variables)
  }, [local, run])

  const reset = useCallback((): void => {
    dispatchingRef.current = false
    setLocal({ status: "idle" })
  }, [])

  useReportShownFailure(
    local.status === "failed" ? { error: local.error, attempt } : null,
    mapError
  )

  const state: Intent<TData> = ((): Intent<TData> => {
    switch (local.status) {
      case "idle": {
        return idle()
      }
      case "working": {
        return working()
      }
      case "succeeded": {
        return succeeded(local.value)
      }
      case "failed": {
        // oxlint-disable-next-line react/refs -- `retry` closes over `dispatchingRef` (the thundering-herd guard above) but only reads `.current` when actually invoked later, never during this render - see use-intent.ts's identical justification.
        return failed(mapError(local.error), retry)
      }
      default: {
        return assertNever(local)
      }
    }
  })()

  return {
    state,
    presentation: options.presentation,
    start: run,
    reset,
    letGo,
    attempt,
  }
}
