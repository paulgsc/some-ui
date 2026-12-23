import { z } from "zod"
/**
 * The notes home keeps on the feeds' episodes (SFEED6, #2745), as the phone
 * reads them (#4269): `GET /feeds/:feed/notes` for each feed (paulgsc/server
 * `handlers::episode_notes`, `episode_note_repo::Held`), kept as home last
 * gave it (`./home-notes`). What each answer comes to is pure, so every
 * answer is held by a test.
 */

import type { Feed } from "@/lib/feeds"
import { FEEDS } from "@/lib/feeds"

import type { Note } from "./model"
import { NoteSchema } from "./model"

/** A record as home gave it, with the feed it was asked for. */
export type GivenNote = Readonly<Record<string, unknown>>

/** A note as home gives it back, with when it came to keep it. */
export type HomeNote = { readonly note: Note; readonly storedAt: string }

const StoredAtSchema = z.object({ storedAt: z.string().min(1) })

/**
 * One of home's records as a note, or null where this build can't read it
 * (one a later build left, in words this one lacks). Home gives a note with
 * nothing said a null `take`.
 */
export function noteFromHome({ take, ...record }: GivenNote): HomeNote | null {
  const at = StoredAtSchema.safeParse(record)
  const note = NoteSchema.safeParse(take == null ? record : { ...record, take })
  return at.success && note.success
    ? { note: note.data, storedAt: at.data.storedAt }
    : null
}

/** Every note a screen shows, and when home came to keep each it holds. */
export type EveryNote = {
  /** Oldest written first. */
  readonly notes: ReadonlyArray<Note>
  readonly storedAt: ReadonlyMap<string, string>
}

/**
 * Every note the owner left: home's, whichever phone left them, and `own`,
 * this phone's, that home doesn't list. A note never changes once kept, so
 * one both hold is one note.
 */
export function everyNote(
  own: ReadonlyArray<Note>,
  held: ReadonlyArray<GivenNote>
): EveryNote {
  const home = held.flatMap((record) => noteFromHome(record) ?? [])
  const byId = new Map(
    [...own, ...home.map(({ note }) => note)].map((note) => [note.id, note])
  )
  return {
    notes: [...byId.values()].sort(
      (a, b) => Date.parse(a.writtenAt) - Date.parse(b.writtenAt)
    ),
    storedAt: new Map(home.map(({ note, storedAt }) => [note.id, storedAt])),
  }
}

/**
 * The feeds whose notes wait on the phone because home keeps none on them
 * yet (`notYet`), among those `notes` are on, in `FEEDS`' order (#3035).
 */
export const waitingFeeds = (
  notYet: ReadonlySet<Feed>,
  notes: ReadonlyArray<{ readonly feed: Feed }>
): ReadonlyArray<Feed> =>
  FEEDS.filter(
    (feed) => notYet.has(feed) && notes.some((note) => note.feed === feed)
  )
