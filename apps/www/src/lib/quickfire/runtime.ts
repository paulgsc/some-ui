/**
 * Runs Quickfire on the phone (QF2, paulgsc/some-ui#4471): the sets open now,
 * the picks made and the copy for a chat. The spoken reason is the take
 * pattern's (`./index`).
 *
 * **The phone never says whether a pick was right.** Nothing here could: a set
 * holds no answer, and a pick is kept as made, said back only as the letter
 * picked. Picking another choice adds a pick, and the last one stands.
 */
import type { CopySignal, CopyState } from "@some-ui/core-utils"
import {
  createListeners,
  runCopy,
  settleCopy,
  startCopy,
} from "@some-ui/core-utils"
import type { QuickfirePick, QuickfireSet } from "@some-ui/interview-week"
import { copyForChat, reasonRef } from "@some-ui/interview-week"

import type { QuickfireStore } from "./store"

export type QuickfirePorts = {
  readonly store: QuickfireStore
  /** Puts text on the clipboard; rejects when it is refused. */
  readonly write: (text: string) => Promise<void>
  /** Milliseconds since the epoch. */
  readonly now: () => number
}

export type QuickfireSnapshot = {
  /** The sets open now, in the order they came. */
  readonly sets: ReadonlyArray<QuickfireSet>
  readonly picks: ReadonlyArray<QuickfirePick>
  /** The copy last asked for; `what` is its card's ref (`reasonRef`), or null before any. */
  readonly copy: CopyState<string | null>
  /** The last pick couldn't be kept on this phone. */
  readonly notKept: boolean
}

export type Quickfire = {
  readonly getSnapshot: () => QuickfireSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly pick: (set: string, card: string, choice: string) => void
  readonly copy: (set: string, card: string) => void
  /** Reads again what this phone holds, as when a set came from home. */
  readonly refresh: () => void
}

/** The sets whose week holds `at`. */
export const openSets = (
  sets: ReadonlyArray<QuickfireSet>,
  at: number
): ReadonlyArray<QuickfireSet> =>
  sets.filter(
    ({ opens, due }) => Date.parse(opens) <= at && at <= Date.parse(due)
  )

/** The letter picked on a card: the last one made; null for none. */
export const pickedOf = (
  picks: ReadonlyArray<QuickfirePick>,
  set: string,
  card: string
): string | null =>
  picks.filter((pick) => pick.set === set && pick.card === card).at(-1)
    ?.choice ?? null

export function createQuickfire({
  store,
  write,
  now,
}: QuickfirePorts): Quickfire {
  const listeners = createListeners()
  const held = (): Pick<QuickfireSnapshot, "sets" | "picks"> => ({
    sets: openSets(store.sets(), now()),
    picks: store.picks(),
  })
  let snapshot: QuickfireSnapshot = {
    ...held(),
    copy: { kind: "idle", seq: 0, what: null },
    notKept: false,
  }
  const set = (next: Partial<QuickfireSnapshot>): void => {
    snapshot = { ...snapshot, ...next }
    listeners.notify()
  }
  const cardOf = (
    id: string,
    card: string
  ): QuickfireSet["cards"][number] | undefined =>
    snapshot.sets
      .find((each) => each.id === id)
      ?.cards.find((each) => each.id === card)
  const settle = (signal: CopySignal): void => {
    const copy = settleCopy(snapshot.copy, signal)
    if (copy !== snapshot.copy) set({ copy })
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: listeners.add,
    pick: (id, card, choice): void => {
      const offered = cardOf(id, card)?.choices.some(
        (each) => each.id === choice
      )
      if (offered !== true) return
      if (pickedOf(snapshot.picks, id, card) === choice) return
      const at = new Date(now()).toISOString()
      const kept = store.pick({ set: id, card, choice, at })
      set({ picks: store.picks(), notKept: !kept })
    },
    copy: (id, card): void => {
      const asked = cardOf(id, card)
      if (asked === undefined) return
      const copy = startCopy(snapshot.copy, reasonRef(id, card))
      set({ copy })
      const picked = pickedOf(snapshot.picks, id, card)
      runCopy(
        write,
        copy.seq,
        copyForChat({ card: asked, picked, said: null }),
        settle
      )
    },
    refresh: () => set(held()),
  }
}
