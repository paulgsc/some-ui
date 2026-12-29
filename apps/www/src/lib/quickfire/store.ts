/**
 * What Quickfire keeps on this phone (QF2, paulgsc/some-ui#4471): the sets
 * home gave it, a cache of the newest (`quickfireSets`, C2415), and the picks
 * home hasn't answered that it holds, which leave once it has
 * (`lib/home-link/quickfire`). Both are read entry by entry, so one this
 * build can't read hides no other (KR1). Neither holds a right answer: a set
 * has none (`@some-ui/interview-week`'s `readSet` refuses one that does).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  contentRoomFor,
  createListeners,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"
import type { QuickfirePick, QuickfireSet } from "@some-ui/interview-week"
import {
  QuickfirePickSchema,
  readSet,
  reasonRef,
} from "@some-ui/interview-week"
import { z } from "zod"

const SETS_KEY = "some-ui:quickfire.sets"
const PICKS_KEY = "some-ui:quickfire.picks"

/**
 * A pick as this phone keeps it. `known` is when this phone first had it, by
 * its own clock: as it was made here, or as another phone's was read from
 * home. A reason, timed by the same clock, was said for the last pick known
 * then, whatever came since. Home isn't told it.
 */
export const KeptPickSchema = QuickfirePickSchema.extend({
  known: z.iso.datetime({ offset: true }).optional(),
})
export type KeptPick = z.infer<typeof KeptPickSchema>

const readSets = onJson(
  salvageList((value): value is QuickfireSet => readSet(value).ok)
)
const readPicks = onJson(
  salvageList(
    (value): value is KeptPick => KeptPickSchema.safeParse(value).success
  )
)

/** A pick's name: its card and when it was made, one pick to an instant (home's rule). */
export const pickId = ({
  set,
  card,
  at,
}: Pick<QuickfirePick, "set" | "card" | "at">): string =>
  `${reasonRef(set, card)}@${at}`

export type QuickfireStore = {
  readonly sets: () => ReadonlyArray<QuickfireSet>
  /** Keeps `set` beside the others, the oldest leaving past the cap, unless its id is held; false when not kept. */
  readonly hold: (set: QuickfireSet) => boolean
  /** The picks home hasn't answered that it holds. */
  readonly picks: () => ReadonlyArray<KeptPick>
  /** Adds `pick` after the others; false when not kept. */
  readonly pick: (pick: KeptPick) => boolean
  /** Lets go of the pick named `id` (`pickId`), which home holds. */
  readonly letGo: (id: string) => void
  /** Called after each change here. */
  readonly subscribe: (listener: () => void) => () => void
  /** Moves with each pick made: what the lane sends. */
  readonly revision: () => number
}

export function quickfireStore(storage: KeyedStorage | null): QuickfireStore {
  const listeners = createListeners()
  let made = 0
  const sets = (): ReadonlyArray<QuickfireSet> =>
    openKept(storage, SETS_KEY, readSets, []).value
  const picks = (): ReadonlyArray<KeptPick> =>
    openKept(storage, PICKS_KEY, readPicks, []).value
  const told = (kept: boolean): boolean => {
    if (kept) listeners.notify()
    return kept
  }
  return {
    sets,
    hold: (set): boolean => {
      const held = sets()
      if (held.some(({ id }) => id === set.id)) return true
      if (!readSet(set).ok) return false
      const leaving = new Set(
        contentRoomFor(
          "quickfireSets",
          held,
          1,
          () => true,
          ({ opens }) => Date.parse(opens)
        )
      )
      const kept = held.filter((each) => !leaving.has(each))
      return told(writeKept(storage, SETS_KEY, [...kept, set], readSets))
    },
    picks,
    pick: (pick): boolean => {
      const kept = writeKept(storage, PICKS_KEY, [...picks(), pick], readPicks)
      if (kept) made += 1
      return told(kept)
    },
    letGo: (id): void => {
      const held = picks()
      const left = held.filter((pick) => pickId(pick) !== id)
      if (left.length < held.length)
        told(writeKept(storage, PICKS_KEY, left, readPicks))
    },
    subscribe: listeners.add,
    revision: () => made,
  }
}
