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

/** Whether two are one pick: a moment let go of by one may be another's since (`moveTo`). */
export const samePick = (one: QuickfirePick, other: QuickfirePick): boolean =>
  pickId(one) === pickId(other) && one.choice === other.choice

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
  /** Lets go of `pick`, which home holds. */
  readonly letGo: (pick: QuickfirePick) => void
  /** Which pick each reason on this phone was said for. */
  readonly said: () => ReadonlyArray<SaidFor>
  /** Notes it for one reason, beside the newest of the others: as many as the desk keeps reasons. */
  readonly tie: (said: SaidFor) => void
  /** Called after each change here. */
  readonly subscribe: (listener: () => void) => () => void
  /** Moves with each pick made or moved: what the lane sends. */
  readonly revision: () => number
}

export function quickfireStore(storage: KeyedStorage | null): QuickfireStore {
  const listeners = createListeners()
  let made = 0
  // The names picks went by before they were given new moments, by name and
  // letter: a reason under way was started for one, and is tied by it after.
  const renamed = new Map<string, string>()
  const nameNow = ({ pick, choice }: Omit<SaidFor, "take">): string => {
    let name = pick
    for (;;) {
      const next = renamed.get(`${name} ${choice}`)
      if (next === undefined) return name
      name = next
    }
  }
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
      const names: Array<Record<"from" | "to" | "choice", string>> = []
      const moved = picks().map((pick) => {
        const at = moments.get(pickId(pick))
        if (at === undefined) return pick
        const next = { ...pick, at }
        const { choice } = pick
        names.push({ from: pickId(pick), to: pickId(next), choice })
        return next
      })
      if (!writeKept(storage, PICKS_KEY, moved, readPicks)) return
      for (const { from, to, choice } of names) {
        // What it goes by now leads nowhere else, so no name leads to itself.
        renamed.delete(`${to} ${choice}`)
        renamed.set(`${from} ${choice}`, to)
      }
      const notes = said().map((each) => ({ ...each, pick: nameNow(each) }))
      writeKept(storage, SAID_KEY, notes, readSaid)
      made += 1
      told(true)
    },
    letGo: (pick): void => {
      const held = picks()
      const left = held.filter((each) => !samePick(each, pick))
      if (left.length < held.length)
        told(writeKept(storage, PICKS_KEY, left, readPicks))
    },
    said,
    tie: (each): void => {
      const kept = [...said(), { ...each, pick: nameNow(each) }].slice(
        -QUICKFIRE_TAKES_MAX
      )
      told(writeKept(storage, SAID_KEY, kept, readSaid))
    },
    subscribe: listeners.add,
    revision: () => made,
  }
}
