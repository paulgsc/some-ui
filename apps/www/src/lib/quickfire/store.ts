/**
 * What Quickfire keeps on this phone (QF2, paulgsc/some-ui#4471): the sets
 * home gave it, a cache of the newest (`quickfireSets`, C2415), and the picks
 * home hasn't answered that it holds, which leave once it has
 * (`lib/home-link/quickfire`), and which pick each reason was said for. Each is read entry by entry, so one this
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

import { QUICKFIRE_TAKES_MAX } from "./budget"

const SETS_KEY = "some-ui:quickfire.sets"
const PICKS_KEY = "some-ui:quickfire.picks"
const SAID_KEY = "some-ui:quickfire.said"

/**
 * The pick a reason was said for: the one on its card as it was started, by
 * its name (`pickId`) and its letter. Noted then, and never worked out later
 * from times: another phone's pick may come at any moment, made at any.
 */
const SaidForSchema = z.strictObject({
  take: z.string(),
  pick: z.string(),
  choice: z.string(),
})
export type SaidFor = z.infer<typeof SaidForSchema>

const readSets = onJson(
  salvageList((value): value is QuickfireSet => readSet(value).ok)
)
const readPicks = onJson(
  salvageList(
    (value): value is QuickfirePick =>
      QuickfirePickSchema.safeParse(value).success
  )
)

const readSaid = onJson(
  salvageList(
    (value): value is SaidFor => SaidForSchema.safeParse(value).success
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
  readonly picks: () => ReadonlyArray<QuickfirePick>
  /** Adds `pick` after the others; false when not kept. */
  readonly pick: (pick: QuickfirePick) => boolean
  /**
   * Gives unsent picks new moments, by the names they had, their reasons'
   * notes with them (`./moments`).
   */
  readonly moveTo: (moments: ReadonlyMap<string, string>) => void
  /** Lets go of the pick named `id` (`pickId`), which home holds. */
  readonly letGo: (id: string) => void
  /** Which pick each reason on this phone was said for. */
  readonly said: () => ReadonlyArray<SaidFor>
  /** A reason is started for `pick`, or for none; the last one begun is remembered. */
  readonly begin: (pick: Omit<SaidFor, "take"> | null) => void
  /** Notes `take` as the reason begun, beside the newest of the others: as many as the desk keeps reasons. */
  readonly tie: (take: string) => void
  /** Called after each change here. */
  readonly subscribe: (listener: () => void) => () => void
  /** Moves with each pick made or moved: what the lane sends. */
  readonly revision: () => number
}

export function quickfireStore(storage: KeyedStorage | null): QuickfireStore {
  const listeners = createListeners()
  let made = 0
  // The pick the reason under way is for, moved with it as the notes are.
  let begun: Omit<SaidFor, "take"> | null = null
  const sets = (): ReadonlyArray<QuickfireSet> =>
    openKept(storage, SETS_KEY, readSets, []).value
  const picks = (): ReadonlyArray<QuickfirePick> =>
    openKept(storage, PICKS_KEY, readPicks, []).value
  const said = (): ReadonlyArray<SaidFor> =>
    openKept(storage, SAID_KEY, readSaid, []).value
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
    moveTo: (moments): void => {
      if (moments.size === 0) return
      // By name and letter: home may have another pick by the same name.
      const names = new Map<string, string>()
      const moved = picks().map((pick) => {
        const at = moments.get(pickId(pick))
        if (at === undefined) return pick
        const next = { ...pick, at }
        names.set(`${pickId(pick)} ${pick.choice}`, pickId(next))
        return next
      })
      if (!writeKept(storage, PICKS_KEY, moved, readPicks)) return
      const follow = <Note extends Omit<SaidFor, "take">>(
        note: Note
      ): Note => ({
        ...note,
        pick: names.get(`${note.pick} ${note.choice}`) ?? note.pick,
      })
      if (begun !== null) begun = follow(begun)
      writeKept(storage, SAID_KEY, said().map(follow), readSaid)
      made += 1
      told(true)
    },
    letGo: (id): void => {
      const held = picks()
      const left = held.filter((pick) => pickId(pick) !== id)
      if (left.length < held.length)
        told(writeKept(storage, PICKS_KEY, left, readPicks))
    },
    said,
    begin: (pick): void => {
      begun = pick
    },
    tie: (take): void => {
      if (begun === null) return
      const kept = [...said(), { take, ...begun }].slice(-QUICKFIRE_TAKES_MAX)
      begun = null
      told(writeKept(storage, SAID_KEY, kept, readSaid))
    },
    subscribe: listeners.add,
    revision: () => made,
  }
}
