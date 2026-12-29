/**
 * What Quickfire keeps on this phone (QF2, paulgsc/some-ui#4471): the sets
 * home gave it, each the copy first read under its id, and every pick made,
 * which only grows. Both are read entry by entry, so one this build can't read
 * hides no other (KR1). The sets are home's content, a cache to be capped once
 * something fetches them (#4472). Neither holds a right answer: a set has none
 * (`@some-ui/interview-week`'s `readSet` refuses one that does).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { onJson, openKept, salvageList, writeKept } from "@some-ui/core-utils"
import type { QuickfirePick, QuickfireSet } from "@some-ui/interview-week"
import { QuickfirePickSchema, readSet } from "@some-ui/interview-week"
const SETS_KEY = "some-ui:quickfire.sets"
const PICKS_KEY = "some-ui:quickfire.picks"

const readSets = onJson(
  salvageList((value): value is QuickfireSet => readSet(value).ok)
)
const readPicks = onJson(
  salvageList(
    (value): value is QuickfirePick =>
      QuickfirePickSchema.safeParse(value).success
  )
)

export type QuickfireStore = {
  readonly sets: () => ReadonlyArray<QuickfireSet>
  /** Keeps `set` beside the others, unless its id is held; false when not kept. */
  readonly hold: (set: QuickfireSet) => boolean
  readonly picks: () => ReadonlyArray<QuickfirePick>
  /** Adds `pick` after the others; false when not kept. */
  readonly pick: (pick: QuickfirePick) => boolean
}

export function quickfireStore(storage: KeyedStorage | null): QuickfireStore {
  const sets = (): ReadonlyArray<QuickfireSet> =>
    openKept(storage, SETS_KEY, readSets, []).value
  const picks = (): ReadonlyArray<QuickfirePick> =>
    openKept(storage, PICKS_KEY, readPicks, []).value
  return {
    sets,
    hold: (set): boolean => {
      const held = sets()
      return (
        held.some(({ id }) => id === set.id) ||
        (readSet(set).ok &&
          writeKept(storage, SETS_KEY, [...held, set], readSets))
      )
    },
    picks,
    pick: (pick) =>
      writeKept(storage, PICKS_KEY, [...picks(), pick], readPicks),
  }
}
