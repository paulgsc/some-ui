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
 *   written first show only on the phone that left them, and a note in words
 *   this build lacks isn't shown until it is updated; either way the count
 *   and the page say there are more (`unshownOn`), of those with no room only
 *   once home has been read since the app started. What was said with a note
 *   left on another phone isn't played here: the page says it was said. A
 *   note home held and then lost, put back from an older backup, is still
 *   said to be on home by the phone that left it, and isn't sent again.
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

import { noteFromHome } from "./home"
import type { Note } from "./model"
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

/** A note's key: the episode it is on, then its id. */
const keyIn = (feed: string, episode: string, id: string): string =>
  `${feed} ${episode} ${id}`
const keyOfNote = ({ feed, episode, id }: Held): string =>
  keyIn(String(feed), String(episode), id)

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
    keyOf: keyOfNote,
    onPage: (feed, key) => key.startsWith(`${feed} `),
    // None of this phone's own stands aside for home's: the answer is kept whole.
    heldAsIs: () => Promise.resolve({}),
    same: () => false,
    takes: () => true,
    order: (record) => Date.parse(String(record.writtenAt)) || 0,
    maxBytes: COPIES.episodeNotes.bytes,
  })

const ports = phoneCopy("episodeNotes")

export const homeNotes = notesCopy({ ...ports, ask: askEpisodeNotes })

/** Which pairing the phone is under, as a page watches it: a word that moves with it. */
export const notesPairing = {
  subscribe: ports.watchPairing,
  getSnapshot: (): string => {
    const now = pairing()
    return now.kind === "paired" ? `paired ${now.id}` : now.kind
  },
} as const

/**
 * Whether the last read heard home on `feed` (every feed, absent): what a
 * screen shows of its notes, with what `unshownOn` counts, is then all there
 * are. A feed home keeps no
 * notes on yet was heard, and so was everything with no home to ask.
 */
export const wasHeard = (end: NotesEnd | null, feed?: Feed): boolean =>
  end?.kind === "unpaired" ||
  (end?.kind === "read" &&
    !end.passed.some(
      ({ page, kind }) =>
        kind === "unreadable" && (feed === undefined || page === feed)
    ))

/**
 * How many of the notes home gave on `episode` (on any, absent) this phone
 * can't show: those its copy had no room for, but for its `own`, and those in
 * words this build can't read.
 */
export const unshownOn = (
  end: NotesEnd | null,
  held: ReadonlyArray<Held>,
  own: ReadonlyArray<Note>,
  on?: { readonly feed: Feed; readonly episode: string }
): number => {
  const mine = new Set(own.map((n) => keyIn(n.feed, n.episode, n.id)))
  const under = on === undefined ? "" : keyIn(on.feed, on.episode, "")
  const unread = held.filter((record) => noteFromHome(record) === null)
  return [...(end?.lacks ?? []), ...unread.map(keyOfNote)].filter(
    (key) => !mine.has(key) && key.startsWith(under)
  ).length
}

/** What a drag down reads again while a screen shows notes. */
const notesRefresher: Refresher = {
  what: FEEDBACK_WORDS.pull,
  checkAgain: async () => {
    await homeNotes.refresh()
    if (!wasHeard(homeNotes.ended()))
      throw new Error("home's notes couldn't be read just now")
  },
  stands: () => wasHeard(homeNotes.ended()),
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
 * (PO1, #3157). A page reads them again as `notesPairing` moves.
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
