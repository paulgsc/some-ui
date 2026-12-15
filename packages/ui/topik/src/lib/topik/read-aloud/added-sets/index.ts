/**
 * Word sets added on the phone: every word read-aloud reads comes from one,
 * a deck picked from storage and kept on the device. Nothing is compiled in;
 * the sets this repo keeps (`packages/some-content/prompts/read-aloud-
 * generator/sets`) reach the phone the same way an agent's do
 * (adaptive-learning canon Def. 1.3, Cor. 4.6 (iii), Rem. 7.5).
 *
 * A word is one concept wherever it is read, so an added set's words join
 * the one vocabulary by id: a word the phone already names keeps its pace.
 * A set that names an id the phone holds under another dictionary form is
 * claiming a different word with it, so that word, and every line written
 * with it, is dropped from the set rather than read under the wrong
 * meaning. Lines are the set's own: each is filed under the set's id, so two
 * sets that both call a line `cafe-1` never collide.
 *
 * Everything here is pure. The store keeps the list (`adapter/read-aloud-
 * store`), and the handheld lesson offers the newest unopened ones first.
 *
 * A set is content, not the record (#3983, call C2415, which moves C232): the
 * phone keeps at most `ADDED_SET_LIMIT`, first in, first out, and the oldest
 * leaves to make room for a new one once home's Korean record holds it as it
 * is (`setsLeaving`, over core-utils' `contentRoomFor`). What the owner made
 * of it stays: each word's pace, each sentence's tally row, the lens record
 * and the practice record are kept on the phone as they are, and home's copy
 * of the set still reads them. A set an older build archived (MD7, C232) is
 * set aside: out of Read aloud, the lens and "Ready for you" until its scene
 * opens it again, and first to leave. Nothing archives one now.
 */

import {
  CONTENT_CACHES,
  contentRoomFor,
  isRecord,
  jsonValues,
  type Salvaged,
} from "@some-ui/core-utils"
import type {
  ReadAloudDeck,
  ReadAloudLevel,
} from "@topik/lib/topik/read-aloud/content"
import { parseReadAloudDeck } from "@topik/lib/topik/read-aloud/content"
import { z } from "zod"

/** "Read aloud": every set as one deck. Not kebab-case, so no set's id. */
export const ALL_SETS_ID = ":all"

/**
 * How many sets the phone keeps, a set aside one too: the owner's 50, so the
 * phone still has cards away from home (#3983). Its home is `CONTENT_CACHES`.
 */
export const ADDED_SET_LIMIT = CONTENT_CACHES.wordSets.cap

export type AddedSet = {
  /** As parsed when it was added: the set's own ids, unfiled. */
  deck: ReadAloudDeck
  /** ISO. */
  addedAt: string
  /** ISO; null until the learner first opens it. */
  openedAt: string | null
  /**
   * ISO; when an older build archived it (MD7, retired by C2415), null while
   * it is in use. Nothing sets it now.
   */
  archivedAt: string | null
}

/** Whether the set is in use: not set aside. */
const inUse = (set: AddedSet): boolean => set.archivedAt === null

/** The sets in use, in their order: what Read aloud and the menu read. */
export const setsInUse = (added: ReadonlyArray<AddedSet>): Array<AddedSet> =>
  added.filter(inUse)

export type SetIntake =
  | { ok: true; deck: ReadAloudDeck; dropped: number }
  | { ok: false; error: string }

/** Every line's level, the highest: what the set was written for. */
export const setLevel = (deck: ReadAloudDeck): ReadAloudLevel =>
  deck.lines.reduce<ReadAloudLevel>(
    (top, line) => (line.level > top ? line.level : top),
    1
  )

/** The set as the drill reads it: its lines filed under its id. */
const filed = (deck: ReadAloudDeck): ReadAloudDeck => ({
  ...deck,
  lines: deck.lines.map((line) => ({ ...line, id: `${deck.id}.${line.id}` })),
})

/**
 * `deck` without the words `known` names under another dictionary form, and
 * without the lines written with one of them.
 */
function withoutConflicts(
  deck: ReadAloudDeck,
  known: ReadonlyMap<string, string>
): ReadAloudDeck {
  const clashing = new Set(
    deck.words
      .filter((word) => {
        const lemma = known.get(word.id)
        return lemma !== undefined && lemma !== word.lemma
      })
      .map((word) => word.id)
  )
  if (clashing.size === 0) return deck
  return {
    ...deck,
    words: deck.words.filter((word) => !clashing.has(word.id)),
    lines: deck.lines.filter((line) =>
      line.words.every((occurrence) => !clashing.has(occurrence.wordId))
    ),
  }
}

export type ResolvedSets = {
  /**
   * Every set as one vocabulary, read aloud: "Read aloud". Its words are
   * every set's, an archived set's too, so each keeps its pace; its lines
   * are every set's in use but a lens set's, which are there to be asked
   * about.
   */
  all: ReadAloudDeck
  /** Every line with a lens, from sets in use, lens sets and sets serving both. */
  lens: ReadAloudDeck
  /** Each set as the drill reads it on its own, by the set's id, archived ones too. */
  sets: ReadonlyMap<string, ReadAloudDeck>
}

/**
 * The added sets, oldest first, as the drill reads them. A set's words are
 * judged against every earlier set's.
 */
export function resolveSets(added: ReadonlyArray<AddedSet>): ResolvedSets {
  const known = new Map<string, string>()
  const words: ReadAloudDeck["words"] = []
  const lines: ReadAloudDeck["lines"] = []
  const lensLines: ReadAloudDeck["lines"] = []
  const sets = new Map<string, ReadAloudDeck>()
  for (const set of added) {
    const { deck } = set
    const kept = filed(withoutConflicts(deck, known))
    for (const word of kept.words) {
      if (known.has(word.id)) continue
      known.set(word.id, word.lemma)
      words.push(word)
    }
    if (inUse(set)) {
      if (kept.practice !== "lens") lines.push(...kept.lines)
      lensLines.push(...kept.lines.filter((line) => line.lens !== undefined))
    }
    sets.set(deck.id, kept)
  }
  const all = { id: ALL_SETS_ID, title: "Every word set", words, lines }
  return { all, lens: { ...all, lines: lensLines }, sets }
}

/**
 * The words `before` names and `after` does not, or names under another
 * dictionary form: a set picked again that dropped them, or that put its id
 * on a different word. Their paces go with them (Rem. 7.5); nothing else
 * prunes the pace book, so a word no set names yet keeps its pace until one
 * does.
 */
export function wordsLeaving(
  before: ReadonlyArray<AddedSet>,
  after: ReadonlyArray<AddedSet>
): Set<string> {
  const kept = new Map(
    resolveSets(after).all.words.map((word) => [word.id, word.lemma])
  )
  return new Set(
    resolveSets(before)
      .all.words.filter((word) => kept.get(word.id) !== word.lemma)
      .map((word) => word.id)
  )
}

const isDeck = (value: unknown): boolean =>
  isRecord(value) && "schemaVersion" in value && "lines" in value

/**
 * A picked file's text as a set the phone can add, judged against what it
 * already holds. Never throws. Lines the parse or a word clash drops are
 * counted, not refused: an error costs material, not the set.
 */
export function intakeSet(
  text: string,
  added: ReadonlyArray<AddedSet>
): SetIntake {
  const raw = jsonValues(text).find(isDeck)
  if (raw === undefined) {
    return { ok: false, error: "That file isn't a word set." }
  }
  const parsed = parseReadAloudDeck(raw)
  if (!parsed.ok) {
    return { ok: false, error: "That word set can't be read." }
  }
  const { deck } = parsed
  // Room under `ADDED_SET_LIMIT` is the group's to make (`setsLeaving`).
  const after = resolveSets(addSet(added, deck, "")).sets
  const kept = after.get(deck.id)
  if (kept === undefined || kept.lines.length === 0) {
    return { ok: false, error: "No line in that word set can be read." }
  }
  // A set picked again can drop a word another set's lines were judged by.
  const emptied = added.find(
    (set) =>
      set.deck.id !== deck.id && after.get(set.deck.id)?.lines.length === 0
  )
  if (emptied !== undefined) {
    return {
      ok: false,
      error: `That word set would leave "${emptied.deck.title}" with nothing to read.`,
    }
  }
  const authored =
    isRecord(raw) && Array.isArray(raw.lines)
      ? raw.lines.length
      : deck.lines.length
  return { ok: true, deck, dropped: authored - kept.lines.length }
}

/**
 * `added` with `deck` in it. A new set goes last; a set picked again under
 * the same id replaces the one kept in its place, so which set's word wins a
 * clash does not move, and reads as new: unopened. A set aside picked
 * again comes back in use and keeps its first open, as opening its scene
 * again does.
 */
export function addSet(
  added: ReadonlyArray<AddedSet>,
  deck: ReadAloudDeck,
  at: string
): Array<AddedSet> {
  const fresh: AddedSet = {
    deck,
    addedAt: at,
    openedAt: null,
    archivedAt: null,
  }
  return added.some((set) => set.deck.id === deck.id)
    ? added.map((set) =>
        set.deck.id !== deck.id
          ? set
          : set.archivedAt === null
            ? fresh
            : { ...fresh, openedAt: set.openedAt }
      )
    : [...added, fresh]
}

/** `added` with the set `id` marked opened, the first time only. */
export function openSet(
  added: ReadonlyArray<AddedSet>,
  id: string,
  at: string
): Array<AddedSet> {
  return added.map((set) =>
    set.deck.id === id && set.openedAt === null ? { ...set, openedAt: at } : set
  )
}

/** `added` with the set aside `id` back in use: its scene opened it again. */
export const inUseAgain = (
  added: ReadonlyArray<AddedSet>,
  id: string
): Array<AddedSet> =>
  added.map((set) =>
    set.deck.id === id && set.archivedAt !== null
      ? { ...set, archivedAt: null }
      : set
  )

/** `added` without the sets `ids`. */
export const withoutSets = (
  added: ReadonlyArray<AddedSet>,
  ids: ReadonlySet<string>
): Array<AddedSet> => added.filter((set) => !ids.has(set.deck.id))

/**
 * The words `before` names that `after` names under another dictionary
 * form: a set's leaving would let a later set's clashing word take the id,
 * and with it the pace the phone kept for the first.
 */
function wordsRenamed(
  before: ReadonlyArray<AddedSet>,
  after: ReadonlyArray<AddedSet>
): boolean {
  const kept = new Map(
    resolveSets(after).all.words.map((word) => [word.id, word.lemma])
  )
  return resolveSets(before).all.words.some((word) => {
    const lemma = kept.get(word.id)
    return lemma !== undefined && lemma !== word.lemma
  })
}

/**
 * A set aside leaves before every set in use, then the oldest added first.
 * The offset is far past any day a phone keeps.
 */
const SET_ASIDE_FIRST = 1e13

const leavesFirst = (set: AddedSet): number =>
  set.archivedAt === null
    ? Date.parse(set.addedAt)
    : Date.parse(set.archivedAt) - SET_ASIDE_FIRST

/**
 * The sets that leave the phone to make room for `incoming` new ones under
 * `ADDED_SET_LIMIT` (C2415): the oldest home holds as it is (`held`), set
 * aside ones first, never one of `keep` (the group coming in) and never one
 * whose leaving would put a word id on another word. Empty while there is
 * room; null when home holds too few of them, so nothing comes in.
 */
export function setsLeaving(
  added: ReadonlyArray<AddedSet>,
  incoming: number,
  keep: ReadonlySet<string>,
  held: (set: AddedSet) => boolean
): Array<AddedSet> | null {
  const mayLeave = (set: AddedSet): boolean =>
    !keep.has(set.deck.id) &&
    held(set) &&
    !wordsRenamed(added, withoutSets(added, new Set([set.deck.id])))
  const leaving = contentRoomFor(
    "wordSets",
    added,
    incoming,
    mayLeave,
    leavesFirst
  )
  if (leaving === null || leaving.length < 2) return leaving
  const ids = new Set(leaving.map((set) => set.deck.id))
  return wordsRenamed(added, withoutSets(added, ids)) ? null : leaving
}

/** One set as My data lists it (MD7). */
export type WordSetRow = {
  readonly id: string
  readonly title: string
  /** ISO. */
  readonly addedAt: string
  /** ISO; null until first opened. */
  readonly openedAt: string | null
  /** Set aside by an older build's archive: out of Read aloud. */
  readonly setAside: boolean
  /** The lines it reads, as the drill reads them. */
  readonly lines: number
  /** Whether home holds it as it is, so it may leave to make room. */
  readonly homeHasIt: boolean
}

/** Every set the phone keeps, as My data lists them (MD7). */
export type WordSetsList = {
  /** Most recently added first. */
  readonly sets: ReadonlyArray<WordSetRow>
  readonly limit: number
}

/** `added` as My data lists it, with what home holds of it (`held`). */
export function wordSetsList(
  added: ReadonlyArray<AddedSet>,
  held: (set: AddedSet) => boolean
): WordSetsList {
  const { sets } = resolveSets(added)
  return {
    sets: added
      .map((set): WordSetRow => ({
        id: set.deck.id,
        title: set.deck.title,
        addedAt: set.addedAt,
        openedAt: set.openedAt,
        setAside: set.archivedAt !== null,
        lines: sets.get(set.deck.id)?.lines.length ?? 0,
        homeHasIt: held(set),
      }))
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    limit: ADDED_SET_LIMIT,
  }
}

/**
 * The sets in use not opened yet, most recently added first: "Ready for
 * you".
 */
export const readySets = (added: ReadonlyArray<AddedSet>): Array<AddedSet> =>
  added
    .filter((set) => set.openedAt === null && inUse(set))
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))

const StoredSetSchema = z.object({
  deck: z.unknown(),
  addedAt: z.string(),
  openedAt: z.string().nullable(),
  /** Absent in what builds before archiving wrote: in use. */
  archivedAt: z.string().nullable().optional(),
})

/** A set as the store writes it: its deck in the file format it came in. */
export const storedSet = (
  set: Omit<AddedSet, "archivedAt"> | AddedSet
): unknown => ({
  ...set,
  deck: { schemaVersion: 1, ...set.deck },
})

/**
 * A set as home's Korean record keeps it: `storedSet` without whether it is
 * archived, which stays on this phone (MD7; home keeps every set either way).
 */
export const homeSet = ({ archivedAt: _archived, ...set }: AddedSet): unknown =>
  storedSet(set)

/**
 * The stored list (`storedSet`'s), each deck parsed again on the way out: a
 * set an older build wrote, or one that no longer parses, is left out alone
 * (`whole` false, so the store copies the list aside before writing over
 * it); null for a value that is not a list.
 */
export function readAddedSets(raw: unknown): Salvaged<Array<AddedSet>> | null {
  if (!Array.isArray(raw)) return null
  const sets = raw.flatMap((entry): Array<AddedSet> => {
    const stored = StoredSetSchema.safeParse(entry)
    if (!stored.success) return []
    const parsed = parseReadAloudDeck(stored.data.deck)
    if (!parsed.ok) return []
    return [
      {
        deck: parsed.deck,
        addedAt: stored.data.addedAt,
        openedAt: stored.data.openedAt,
        archivedAt: stored.data.archivedAt ?? null,
      },
    ]
  })
  return { value: sets, whole: sets.length === raw.length }
}
