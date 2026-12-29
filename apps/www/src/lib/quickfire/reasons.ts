/**
 * Quickfire's spoken reasons, each tied to the pick it was said for (QF2,
 * #4471). The tap that starts a reason says which pick is on the card; the
 * take, once the desk lists it under its own id, is noted as said for that
 * pick (`./store`'s `tie`). This follows the desk for as long as the port
 * lives, not the page's, since a reason under way as the page is left is kept
 * after. One whose note was lost (the app closed between) is said for none.
 *
 * A take can be listed late: one the phone refused is kept when it is tried
 * again (VC6), maybe after another was started on its card. So each start has
 * its moment, and a take is the last one started on its card before it ended:
 * one phone, one microphone and one clock, so no other start lies between.
 */
import type { PatternTake, TakePattern } from "@some-ui/voice-capture"

import { QUICKFIRE_TAKES_MAX } from "./budget"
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
  let starts: ReadonlyArray<{
    readonly line: string
    readonly pick: PickOnCard | null
    readonly at: number
  }> = []
  port.subscribe(() => {
    for (const { id, answers, recordedAt } of port.getSnapshot().takes) {
      if (listed.has(id)) continue
      listed.add(id)
      const pick = starts
        .filter(
          ({ line, at }) => line === answers && at <= Date.parse(recordedAt)
        )
        .at(-1)?.pick
      if (pick !== undefined && pick !== null) store.tie({ take: id, ...pick })
    }
  })
  return {
    ...port,
    say: (line, supersedes, pick): void => {
      if (port.pattern.getSnapshot().answers === null)
        starts = [...starts, { line, pick, at: now() }].slice(
          -QUICKFIRE_TAKES_MAX
        )
      port.pattern.tap(line, supersedes)
    },
  }
}
