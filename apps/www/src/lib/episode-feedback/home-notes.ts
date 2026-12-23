/**
 * Every note home keeps on the feeds' episodes, from every phone paired to
 * it, as home last gave them (HOME-STATE, #4269; `lib/home-link/kinds`'
 * `episodeNotes`, over `lib/home-link/home-copy`), so a note left on one
 * phone shows on the other, and away from home both show what home last
 * gave. Kept whole, this phone's own among them: a screen shows home's
 * answer with what home doesn't list yet beside it (`./home`'s `everyNote`).
 *
 * Asked of home, a feed at a time, as a screen that shows notes opens, as
 * the app comes back to the front and on a drag down. A note is a log's
 * record, never changed or deleted on home, so nothing of this phone's is
 * ever hidden by home's answer.
 *
 * EN1 (promise, #4269):
 * - Claim: a note kept on one phone and sent home shows on the other at its
 *   next read with home answering, once; and none this phone kept is ever
 *   left off its screens by what home answers.
 * - Family: which phone left it (this one, another, one reset) × the order
 *   of its keep, its send and each phone's read, a note kept or sent while a
 *   read is under way × home answering, away, busy, or too old to keep notes
 *   on some feeds or any × the pairing (one home, still being read, unpaired,
 *   another home) × the copy full or not.
 * - Tolerance: past the copy's bytes (`home-link/copy-keys`) the notes
 *   written first show only on the phone that left them. A note in words this
 *   build lacks isn't shown until it is updated. What was said with a note
 *   left on another phone isn't played here: the page says it was said.
 * - Proof: `__tests__/two-phones.test.ts`.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { z } from "zod"

import type { Feed } from "@/lib/feeds"
import { FEEDS } from "@/lib/feeds"
import { pairing } from "@/lib/home-link"
import { COPIES } from "@/lib/home-link/copy-keys"
import { episodeNotesWaiting } from "@/lib/home-link/episode-notes"
import { askEpisodeNotes } from "@/lib/home-link/episode-notes-read"
import type {
  DocSpec,
  Held,
  HomeDocs,
  ReadEnd,
} from "@/lib/home-link/home-copy"
import { homeDocs, isHeld } from "@/lib/home-link/home-copy"
import { phoneCopy } from "@/lib/home-link/phone-copy"
import { whileOpen } from "@/lib/home-link/visibility"
import type { Refresher } from "@/lib/pull-refresh/refreshers"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"

import { FEEDBACK_WORDS } from "./words"

export { episodeNotesMoved } from "@/lib/home-link/episode-notes"

/** Home's list of `feed`'s notes, each kept as given with the feed it doesn't name. */
export const notesOf = (feed: Feed): z.ZodType<ReadonlyArray<Held>> =>
  z
    .object({ notes: z.array(z.unknown()) })
    .transform(({ notes }) =>
      notes.filter(isHeld).map((note) => ({ ...note, feed }))
    )

/** How the last read of every feed's notes ended. */
export type NotesEnd = ReadEnd<Feed>

const keyIn = (feed: string, id: string): string => `${feed} ${id}`

/** The copy over `ports`: what the app uses, and what a test hands in. */
export const notesCopy = (
  ports: Pick<
    DocSpec<Feed>,
    "key" | "ask" | "storage" | "inFront" | "pairing" | "watchPairing"
  >
): HomeDocs<Feed> =>
  homeDocs<Feed>({
    ...ports,
    pages: FEEDS,
    // A home that keeps no notes on one feed yet still gives the others'.
    apart: true,
    answer: notesOf,
    keyOf: (record: Held) => keyIn(String(record.feed), record.id),
    onPage: (feed, key) => key.startsWith(keyIn(feed, "")),
    // None of this phone's own stands aside for home's: the answer is kept whole.
    heldAsIs: () => Promise.resolve({}),
    same: () => false,
    takes: () => true,
    order: (record) => Date.parse(String(record.writtenAt)) || 0,
    maxBytes: COPIES.episodeNotes.bytes,
  })

export const homeNotes = notesCopy({
  ...phoneCopy("episodeNotes"),
  ask: askEpisodeNotes,
})

/**
 * Whether the last read heard home on `feed` (every feed, absent): what a
 * screen shows of its notes is then all there are. A feed home keeps no
 * notes on yet was heard, and so was everything with no home to ask.
 */
export const wasHeard = (end: NotesEnd | null, feed?: Feed): boolean =>
  end?.kind === "unpaired" ||
  (end?.kind === "read" &&
    !end.passed.some(
      ({ page, kind }) =>
        kind === "unreadable" && (feed === undefined || page === feed)
    ))

/** What a drag down reads again while a screen shows notes. */
const notesRefresher: Refresher = {
  what: FEEDBACK_WORDS.pull,
  checkAgain: async () => {
    await homeNotes.refresh()
    if (!wasHeard(homeNotes.ended()))
      throw new Error("home's notes couldn't be read just now")
  },
}

/** Asks home for its notes while a screen shows them, until the returned stop. */
export function watchNotes(): () => void {
  const stops = [
    whileOpen(homeNotes.refresh),
    screenRefreshers.register(notesRefresher),
  ]
  return (): void => {
    for (const stop of stops) stop()
  }
}

/**
 * The notes home read back, and refused, as this phone sent them under the
 * pairing now; null while the pairing record is read, when neither is known
 * (PO1, #3157). The page renders again once that record is read.
 */
export function notesAnswered(): {
  readonly held: ReadonlySet<string>
  readonly refused: ReadonlySet<string>
} | null {
  const now = pairing()
  if (now.kind === "reading") return null
  const { held, refused } = episodeNotesWaiting(localStorageOrNull(), now)
  return { held, refused }
}
