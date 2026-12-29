/**
 * Runs Quickfire on the phone (QF2, paulgsc/some-ui#4471): the sets open now,
 * the picks made and the copy for a chat. The spoken reason is the take
 * pattern's (`./index`).
 *
 * **The phone never says whether a pick was right.** Nothing here could: a set
 * holds no answer, and a pick is kept as made, said back only as the letter
 * picked. Picking another choice adds a pick, and the last one stands. A pick
 * is taken only while its set's week runs, by the clock as it is made.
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
  /** Lets go of the last copy: read, or its card left. One under way lands as stale. */
  readonly closeCopy: () => void
  /** Closes the word that a pick wasn't kept; the next one lost says it again. */
  readonly closeNotKept: () => void
  /** Reads again what this phone holds and which weeks run: a set that came, a week that ended. */
  readonly refresh: () => void
}

/**
 * The sets whose week holds `at`. A drill on recorded decisions isn't offered
 * here: how it is picked and told is IW13's (#3181).
 */
const openSets = (
  sets: ReadonlyArray<QuickfireSet>,
  at: number
): ReadonlyArray<QuickfireSet> =>
  sets.filter(
    ({ topic, opens, due }) =>
      topic !== "decisions" && Date.parse(opens) <= at && at <= Date.parse(due)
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
    openSets(store.sets(), now())
      .find((each) => each.id === id)
      ?.cards.find((each) => each.id === card)
  /** `copy` let go, numbered on, so an answer still to come is stale. */
  const noCopy = (): QuickfireSnapshot["copy"] => ({
    kind: "idle",
    seq: snapshot.copy.seq + 1,
    what: null,
  })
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
      if (offered !== true) {
        // Its week may have ended since the page last looked.
        set({ ...held(), notKept: false })
        return
      }
      if (pickedOf(snapshot.picks, id, card) === choice) {
        if (snapshot.notKept) set({ notKept: false })
        return
      }
      const at = new Date(now()).toISOString()
      const kept = store.pick({ set: id, card, choice, at })
      set({
        picks: store.picks(),
        notKept: !kept,
        // What was copied names the pick before.
        ...(kept && snapshot.copy.what === reasonRef(id, card)
          ? { copy: noCopy() }
          : {}),
      })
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
    closeCopy: () => set({ copy: noCopy() }),
    closeNotKept: () => set({ notKept: false }),
    refresh: (): void => {
      const next = held()
      // With no set left to pick in, there is nothing to pick again.
      set({ ...next, notKept: snapshot.notKept && next.sets.length > 0 })
    },
  }
}
