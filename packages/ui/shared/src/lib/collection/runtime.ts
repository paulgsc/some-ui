/**
 * Runs a collection's many-ready act (EDGES, #3981) outside React: the host's
 * run is awaited here, never in a component (R1).
 *
 * - **One run at a time.** A run asked for while one runs is refused.
 * - **Said while it runs,** as a `Waiting` with a way out (`WaitingNotice`):
 *   Stop, which reaches the run and ends it after the item in hand (C2693).
 *   That item may still wait, so then the way out is to stop waiting: the
 *   wait is put away, and its end is said once it comes, unless another run
 *   started since.
 * - **Ends in one notice**: the act's `done` with how many it changed, and
 *   how many a stop left, or
 *   `COLLECTION_WORDS.failed` when the run threw, which `reportFailure`
 *   also reports, so it reaches a release build's log.
 */
import type { Listeners } from "@some-ui/core-utils"
import { createListeners } from "@some-ui/core-utils"
import type { Waiting } from "@some-ui/intent-kit"
import { reportFailure, toIntentError, waiting } from "@some-ui/intent-kit"

import type { ManyAct } from "."
import { COLLECTION_WORDS } from "./words"

/**
 * The host's run of an act on `ids`: how many it changed. One that takes them
 * in turn asks `goesOn` before each, and ends there once it says no.
 */
export type ManyRun = (
  ids: ReadonlyArray<string>,
  goesOn: () => boolean
) => Promise<number> | number

type ActsState =
  | { readonly kind: "idle" }
  | {
      readonly kind: "running"
      readonly waiting: Waiting
      /** Its Stop was tapped: it ends after the item in hand. */
      readonly stopping: boolean
    }
  | {
      readonly kind: "ended"
      readonly said: string
      readonly went: "done" | "failed"
      /** Which end it is, so the same words said twice are told apart. */
      readonly seq: number
    }

export type CollectionActs = {
  readonly subscribe: Listeners["add"]
  readonly getSnapshot: () => ActsState
  /** Runs `act` on `ids`; false while another run waits. */
  readonly run: (
    act: ManyAct<never>,
    ids: ReadonlyArray<string>,
    run: ManyRun
  ) => boolean
  /** Closes what the last run said. */
  readonly dismiss: () => void
}

export function createCollectionActs(): CollectionActs {
  const listeners = createListeners()
  let state: ActsState = { kind: "idle" }
  let current = 0
  let seq = 0
  const set = (next: ActsState): void => {
    state = next
    listeners.notify()
  }
  const end = (token: number, said: string, went: "done" | "failed"): void => {
    if (token !== current) return
    seq += 1
    set({ kind: "ended", said, went, seq })
  }
  return {
    subscribe: listeners.add,
    getSnapshot: () => state,
    run: (act, ids, run): boolean => {
      if (state.kind === "running") return false
      current += 1
      const token = current
      let stopped = false
      const letGo = (): void => {
        if (token === current) set({ kind: "idle" })
      }
      const stop = (): void => {
        if (token !== current) return
        stopped = true
        set({
          kind: "running",
          waiting: waiting(COLLECTION_WORDS.stopping, letGo),
          stopping: true,
        })
      }
      set({
        kind: "running",
        waiting: waiting(act.doing(ids.length), stop),
        stopping: false,
      })
      const failed = (error: unknown): void => {
        reportFailure({
          port: `collection: ${act.does}`,
          error: toIntentError(error),
        })
        end(token, COLLECTION_WORDS.failed(act.label), "failed")
      }
      try {
        void Promise.resolve(run(ids, () => !stopped)).then((changed): void => {
          const left = ids.length - changed
          const said =
            stopped && left > 0
              ? COLLECTION_WORDS.stopped(
                  changed === 0 ? null : act.done(changed),
                  left
                )
              : act.done(changed)
          end(token, said, "done")
        }, failed)
      } catch (error) {
        failed(error)
      }
      return true
    },
    dismiss: (): void => {
      if (state.kind === "ended") set({ kind: "idle" })
    },
  }
}
