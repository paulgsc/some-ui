/**
 * The word sets home's Korean record holds (paulgsc/server
 * `GET /korean/set`, KO-HOME KH4, #2104), read on the LAN while Korean is
 * open. The drain sent each as the phone keeps it (`homeSet`); a set leaves
 * the phone to make room only once home holds it (C2416), so home's list is
 * every set and the phone's is the newest 50 (C2415). The handheld lists
 * the ones no longer on this phone under "Kept on home", and opening one
 * brings it back as a set picked from storage comes in, making room the same
 * way.
 *
 * Nothing here is kept: away from home, what the host last read under its
 * pairing (or nothing) is listed, and the phone's own sets are its offline
 * set.
 */

import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import {
  deckFileOf,
  readAddedSets,
} from "@topik/lib/topik/read-aloud/added-sets"
import { z } from "zod"

/** The host's way to home's Korean record; absent, nothing is listed. */
export type HomeSetsPort = {
  /** Which pairing the answer is for: the query is keyed on it. */
  key: string
  /** Home's answer to `GET /korean/set`, as it came: parsed here. */
  list: () => Promise<unknown>
  /**
   * Away from home (AW1, the link's `away`), until home answers again
   * (KH5): the list says so over itself, and stays as it is (C2507).
   * Absent, home answers.
   */
  away?: boolean
}

/** Home's sets, parsed: what the handheld's query reads. */
export type HomeSetsFeed = {
  key: string
  list: () => Promise<ReadonlyArray<AddedSet>>
  away: boolean
}

const AnswerSchema = z.object({
  entries: z.array(z.object({ body: z.unknown() })),
})

/**
 * Home's sets, each as the phone wrote it. A body this build can't read is
 * left out, not shown broken; an answer that is not one is no sets.
 */
export function parseHomeSets(answer: unknown): Array<AddedSet> {
  const parsed = AnswerSchema.safeParse(answer)
  if (!parsed.success) return []
  return (
    readAddedSets(parsed.data.entries.map((entry) => entry.body))?.value ?? []
  )
}

export function createHomeSetsFeed(port: HomeSetsPort): HomeSetsFeed {
  return {
    key: port.key,
    list: async () => parseHomeSets(await port.list()),
    away: port.away === true,
  }
}

/**
 * Home's sets that are not on this phone, each once (the first named, by
 * its deck), most recently added first: one the phone holds is the
 * phone's to show.
 */
export function onHomeOnly(
  home: ReadonlyArray<AddedSet>,
  added: ReadonlyArray<AddedSet>
): Array<AddedSet> {
  const seen = new Set(added.map((set) => set.deck.id))
  return home
    .filter((set) => {
      if (seen.has(set.deck.id)) return false
      seen.add(set.deck.id)
      return true
    })
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
}

/**
 * The sets that left this phone while the lesson is open, with `leaving`:
 * a set that leaves again replaces what left of it before, so the version
 * listed is the one home holds now.
 */
export function withLeft(
  before: ReadonlyArray<AddedSet>,
  leaving: ReadonlyArray<AddedSet>
): Array<AddedSet> {
  const ids = new Set(leaving.map((set) => set.deck.id))
  return [...leaving, ...before.filter((set) => !ids.has(set.deck.id))]
}

/** A set's deck as the text a set picked from storage comes in. */
export const homeSetText = (set: AddedSet): string =>
  JSON.stringify(deckFileOf(set.deck))
