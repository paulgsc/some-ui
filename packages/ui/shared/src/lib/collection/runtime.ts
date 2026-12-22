/**
 * Runs a collection's many-ready act (EDGES, #3981) outside React: the host's
 * run is awaited here, never in a component (R1), and a run whose wait the
 * person let go is stale, so its late end says nothing.
 *
 * - **One run at a time.** A run asked for while one runs is refused.
 * - **Said while it runs,** as a `Waiting` with a way out (`WaitingNotice`).
 * - **Ends in one notice**: the act's `done` with how many it changed, or
 *   `COLLECTION_WORDS.failed` when the run threw, which `reportFailure`
 *   also reports, so it reaches a release build's log.
 */
import type { Listeners } from "@some-ui/core-utils"
import { createListeners } from "@some-ui/core-utils"
import type { Waiting } from "@some-ui/intent-kit"
import { reportFailure, toIntentError, waiting } from "@some-ui/intent-kit"

import type { ManyAct } from "."
import { COLLECTION_WORDS } from "./words"

/** The host's run of an act on `ids`: how many it changed. */
export type ManyRun = (ids: ReadonlyArray<string>) => Promise<number> | number

export type ActsState =
  | { readonly kind: "idle" }
  | { readonly kind: "running"; readonly waiting: Waiting }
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
      set({
        kind: "running",
        waiting: waiting(act.doing(ids.length), (): void => {
          if (token !== current) return
          current += 1
          set({ kind: "idle" })
        }),
      })
      const failed = (error: unknown): void => {
        reportFailure({
          port: `collection: ${act.does}`,
          error: toIntentError(error),
        })
        end(token, COLLECTION_WORDS.failed(act.label), "failed")
      }
      try {
        void Promise.resolve(run(ids)).then(
          (changed): void => end(token, act.done(changed), "done"),
          failed
        )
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
