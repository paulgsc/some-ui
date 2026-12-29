/**
 * Quickfire's spoken reasons, each tied to the pick it was said for (QF2,
 * #4471). The tap that starts a reason says which pick is on the card; the
 * take, once the desk lists it under its own id, is noted as said for that
 * pick (`./store`'s `tie`). This follows the desk for as long as the port
 * lives, not the page's, since a reason under way as the page is left is kept
 * after. One whose note was lost (the app closed between) is said for none.
 *
 * Only the last start is remembered, and a take is its own when it is on that
 * card and ended no earlier. Any other is said for none: one the phone refused
 * and kept on a later try (VC6), which the desk lists at the next start of the
 * app, or one ended under a clock set back. Unmatched, never put under a pick
 * it wasn't said for.
 */
import type { PatternTake, TakePattern } from "@some-ui/voice-capture"

import type { QuickfireStore, SaidFor } from "./store"

type Desk = {
  readonly pattern: Pick<TakePattern, "tap"> & {
    readonly getSnapshot: () => { readonly answers: string | null }
  }
  readonly getSnapshot: () => {
    readonly takes: ReadonlyArray<
      Pick<PatternTake, "id" | "answers" | "recordedAt">
    >
  }
  readonly subscribe: (listener: () => void) => () => void
}

/** The pick on a card, as a reason is tied to it. */
export type PickOnCard = Omit<SaidFor, "take">

export type WithReasons<Port extends Desk> = Port & {
  /** Starts a reason for `pick` on the card `line` names, or stops the one under way. */
  readonly say: (
    line: string,
    supersedes: string | null,
    pick: PickOnCard | null
  ) => void
}

export function withReasons<Port extends Desk>(
  port: Port,
  store: Pick<QuickfireStore, "tie">,
  now: () => number
): WithReasons<Port> {
  const listed = new Set(port.getSnapshot().takes.map(({ id }) => id))
  let started: { line: string; pick: PickOnCard | null; at: number } | null =
    null
  port.subscribe(() => {
    for (const { id, answers, recordedAt } of port.getSnapshot().takes) {
      if (listed.has(id)) continue
      listed.add(id)
      if (started?.line !== answers) continue
      if (Date.parse(recordedAt) < started.at) continue
      const { pick } = started
      started = null
      if (pick !== null) store.tie({ take: id, ...pick })
    }
  })
  return {
    ...port,
    say: (line, supersedes, pick): void => {
      if (port.pattern.getSnapshot().answers === null)
        started = { line, pick, at: now() }
      port.pattern.tap(line, supersedes)
    },
  }
}
