/**
 * What the read-aloud drill keeps on the device between sittings: each
 * word's pace, the practice record, the set left unfinished, the word
 * sets added from storage, the learner's two answers at a sitting's end and
 * the tally of each sentence shown
 * (adaptive-learning canon Cor. 4.6 (iii), Def. 6.6, Rem. 4.10, Rem. 7.5).
 *
 * The added sets are content, kept so the learner need not pick them again;
 * losing them costs the picking. They are a cache (C2415): at their cap
 * (`CONTENT_CACHES.wordSets`) the oldest home's Korean record holds as it is
 * leaves to make room (`setsLeaving`), by what the host says home holds
 * (`KoreanAtHome`). The others sit outside the belief envelope. The pace book is pacing and nothing more; the record is a count
 * shown to the learner; the unfinished set is a place in content, like the
 * handheld lesson's resume point; the tally is a row per sentence, which the
 * mark on a sentence reads. Losing
 * any of them costs exactly that and nothing else (Thm. 7.2), which is why
 * no failure below stops the drill: a full quota, a private window. The
 * answers, the tally and the sets say whether the phone kept them, for their
 * screen to say; the rest is told once by the app's shell (`reportNotKept`). Everything read is parsed, not trusted, through
 * core-utils' `openKept`: a document an older build wrote, or one that does
 * not parse, is copied aside under `<key>:unreadable:` before anything is
 * written over it, and nothing is written over one that could not be. Nothing
 * here sends any of it anywhere: a paired phone's drain does
 * (`readAloudForHome`), and home's paces and tally rows, read beside it or in
 * it, join the phone's (`../read-aloud-home`, KPT1).
 */

import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  canonicalJson,
  localStorageOrNull,
  onJson,
  openKept,
  writeKept,
} from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"
import type { HomeHolds } from "@some-ui/voice-capture"
import type { KoreanAtHome } from "@topik/lib/topik/adapter/korean-at-home"
import { NOT_AT_HOME } from "@topik/lib/topik/adapter/korean-at-home"
import type {
  AddedSet,
  WordSetsList,
} from "@topik/lib/topik/read-aloud/added-sets"
import {
  homeSet,
  readAddedSets,
  storedSet,
  wordSetsList,
} from "@topik/lib/topik/read-aloud/added-sets"
import type {
  ReadAloudLevel,
  ReadAloudWord,
} from "@topik/lib/topik/read-aloud/content"
import { WordSchema } from "@topik/lib/topik/read-aloud/content"
import type { ReadAloudFeedback } from "@topik/lib/topik/read-aloud/feedback"
import {
  readFeedback,
  storedFeedback,
} from "@topik/lib/topik/read-aloud/feedback"
import type {
  PaceBook,
  PaceEntry,
  PracticeRecord,
} from "@topik/lib/topik/read-aloud/records"
import {
  addRep,
  addSet,
  emptyRecord,
  prunePaceBook,
  readPaceBook,
  readPracticeRecord,
  withPace,
  withRep,
} from "@topik/lib/topik/read-aloud/records"
import type { SetProgress } from "@topik/lib/topik/read-aloud/set-machine"
import type { Tally, TallyRow } from "@topik/lib/topik/read-aloud/tally"
import {
  clearsAt,
  emptyTally,
  joinTally,
  laterOf,
  readTally,
  storedTally,
} from "@topik/lib/topik/read-aloud/tally"
import { z } from "zod"

export const READ_ALOUD_STORAGE_KEYS = {
  paces: "topik:read-aloud-paces",
  record: "topik:read-aloud-record",
  progress: "topik:read-aloud-progress",
  sets: "topik:read-aloud-sets",
  feedback: "topik:read-aloud-feedback",
  tally: "topik:read-aloud-tally",
  tallyCleared: "topik:read-aloud-tally-cleared",
  keptWords: "topik:read-aloud-kept-words",
} as const

/** A counted rep or a finished set, as the drill reports it. */
type ReadAloudCount = { type: "rep"; creditMs: number } | { type: "set" }

/** Home's and the phone's as one, and whether the phone had room to keep that. */
type Joined<T> = { readonly value: T; readonly isKept: boolean }

export type ReadAloudStore = {
  paces: () => PaceBook
  /** After a rep left the word at `pace`; home's may have joined what is kept since the drill began. */
  savePace: (wordId: string, pace: PaceEntry) => void
  /** Every word the vocabulary no longer names starts over (Rem. 7.5). */
  prunePaces: (wordIds: Iterable<string>) => void
  record: () => PracticeRecord
  /** Add a count to the record and return the record as it now stands. */
  count: (event: ReadAloudCount, day: string) => PracticeRecord
  /**
   * The set left unfinished at this level, drawn from the deck `deckId`, or
   * null. One is kept at a time: a set drawn from another deck replaces it.
   */
  progress: (level: ReadAloudLevel, deckId: string) => SetProgress | null
  saveProgress: (
    level: ReadAloudLevel,
    deckId: string,
    progress: SetProgress | null
  ) => void
  /** The word sets added from storage, oldest first. */
  sets: () => Array<AddedSet>
  /** False when the phone couldn't keep them (quota, privacy mode). */
  saveSets: (sets: ReadonlyArray<AddedSet>) => boolean
  /**
   * Whether home's Korean record holds each set as it is now, as this phone
   * last heard (`KoreanAtHome`): only those held may leave to make room, and
   * while it isn't known none does. One reading per call.
   */
  atHome: () => (set: AddedSet) => HomeHolds
  /**
   * The words of sets that left the phone (C2416): each keeps its id, so a
   * later set can't take its pace by naming the id as another word.
   */
  keptWords: () => Array<ReadAloudWord>
  /**
   * Keeps `words`, then `sets`: whether the phone kept both. A set leaves
   * only once its words are kept, so a failed write leaves every set.
   */
  saveSetsKeepingWords: (
    sets: ReadonlyArray<AddedSet>,
    words: ReadonlyArray<ReadAloudWord>
  ) => boolean
  /** What the learner said at the end of a sitting, or null if nothing. */
  feedback: () => ReadAloudFeedback | null
  /** Whether the phone kept it: the learner is told when it did not. */
  saveFeedback: (feedback: ReadAloudFeedback | null) => boolean
  /**
   * The tally of each sentence shown since it was last cleared, joined with
   * `unkept`, the rows a screen holds that the phone may not have kept.
   */
  tally: (unkept?: Tally) => Tally
  /** Whether the phone kept it; the drill runs on either way. */
  saveTally: (tally: Tally) => boolean
  /** When it was last cleared (ISO), or null. */
  tallyCleared: () => string | null
  /** Joins home's paces with those kept. */
  joinPaces: (home: PaceBook) => Joined<PaceBook>
  /** The same of home's rows, and of when it was last cleared there. */
  joinTally: (home: Tally, clearedAt: string | null) => Joined<Tally>
  /** Clears it as of `now` (ISO), here and wherever home hears of it; whether the phone cleared it. */
  clearTally: (now: string) => boolean
}

const Id = z.string().min(1)

const ItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    key: Id,
    wordId: Id,
    text: z.string().min(1),
    lineId: Id,
    syllables: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal("sentence"),
    key: Id,
    lineId: Id,
    text: z.string().min(1),
    syllables: z.number().int().min(0),
    wordIds: z.array(Id),
  }),
])

const ProgressDocumentSchema = z.object({
  version: z.literal(1),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /**
   * Absent in what builds before added sets wrote, whose deck was compiled
   * in: no deck now is that one, so such a set is never resumed.
   */
  deck: z.string().min(1).optional(),
  progress: z.object({
    queue: z
      .array(
        z.object({
          item: ItemSchema,
          role: z.enum(["rep", "return", "introduction"]),
        })
      )
      .min(1),
    returns: z.record(z.string(), z.number().int().min(0)),
    counted: z.number().int().min(0),
    reported: z.boolean(),
    begun: z.boolean().optional(),
  }),
})

type ProgressDocument = z.infer<typeof ProgressDocumentSchema>

function readProgress(raw: unknown): Salvaged<ProgressDocument | null> | null {
  if (raw === null) return { value: null, whole: true }
  const parsed = ProgressDocumentSchema.safeParse(raw)
  return parsed.success ? { value: parsed.data, whole: true } : null
}

/** A reader of a stored document, on its text. */
type Reader<T> = (raw: string) => Salvaged<T> | null

/** The kept words as stored: a word that doesn't parse is left out alone. */
function readKeptWords(raw: unknown): Salvaged<Array<ReadAloudWord>> | null {
  if (!Array.isArray(raw)) return null
  const words = raw.flatMap((entry): Array<ReadAloudWord> => {
    const parsed = WordSchema.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  })
  return { value: words, whole: words.length === raw.length }
}

/** Whether two values are one as home keeps them. */
export const isSame = (a: unknown, b: unknown): boolean =>
  canonicalJson(a) === canonicalJson(b)

/** When the tally was last cleared, as stored. */
export const ClearedSchema = z.object({ clearedAt: z.iso.datetime() })

function readCleared(raw: unknown): Salvaged<string | null> | null {
  const parsed = ClearedSchema.safeParse(raw)
  return parsed.success ? { value: parsed.data.clearedAt, whole: true } : null
}

const READERS = {
  tallyCleared: onJson(readCleared),
  keptWords: onJson(readKeptWords),
  paces: onJson(readPaceBook),
  record: onJson(readPracticeRecord),
  progress: onJson(readProgress),
  sets: onJson(readAddedSets),
  feedback: onJson(readFeedback),
  tally: onJson(readTally),
}

/** A word set as an entry of home's Korean record (KH3). */
const setEntry = (set: AddedSet): KoreanEntry => ({
  kind: "set",
  key: plainKey(set.deck.id),
  body: homeSet(set),
})

/** Those told of each write read aloud keeps (www's drain, to send it). */
const written = new Set<() => void>()

const tellWritten = (): void => {
  for (const listener of written) listener()
}

/**
 * Calls `listener` after each write read aloud's stores keep, in any store
 * on this page. Returns an unsubscribe.
 */
export function onReadAloudWritten(listener: () => void): () => void {
  written.add(listener)
  return (): void => {
    written.delete(listener)
  }
}

export function createReadAloudStore(
  storage: KeyedStorage | null = localStorageOrNull(),
  entriesAtHome: KoreanAtHome["entries"] = NOT_AT_HOME.entries
): ReadAloudStore {
  const read = <T>(key: string, reader: Reader<T>, fallback: T): T =>
    openKept(storage, key, reader, fallback).value

  /**
   * Whether the phone kept `value`; never over a document that could not be
   * read and copied aside. Quota, privacy mode: what was lost is a pace, a
   * count or an answer the learner is told of.
   */
  const write = <T>(
    key: string,
    reader: Reader<T>,
    value: unknown
  ): boolean => {
    const kept = writeKept(storage, key, value, reader)
    if (kept) tellWritten()
    return kept
  }

  /** The same, for what no screen says of itself: the shell tells it. */
  const note = <T>(key: string, reader: Reader<T>, value: unknown): void => {
    if (!write(key, reader, value)) reportNotKept("readAloud")
  }

  const paces = (): PaceBook =>
    read(READ_ALOUD_STORAGE_KEYS.paces, READERS.paces, {})
  const record = (): PracticeRecord =>
    read(READ_ALOUD_STORAGE_KEYS.record, READERS.record, emptyRecord())
  const clearedAt = (): string | null =>
    read(READ_ALOUD_STORAGE_KEYS.tallyCleared, READERS.tallyCleared, null)
  const tally = (unkept: Tally = emptyTally()): Tally =>
    joinTally(
      read(READ_ALOUD_STORAGE_KEYS.tally, READERS.tally, emptyTally()),
      unkept,
      clearedAt()
    )
  const saveTally = (next: Tally): boolean =>
    write(READ_ALOUD_STORAGE_KEYS.tally, READERS.tally, storedTally(next))
  const sets = (): Array<AddedSet> =>
    read(READ_ALOUD_STORAGE_KEYS.sets, READERS.sets, [])
  const saveSets = (next: ReadonlyArray<AddedSet>): boolean =>
    write(READ_ALOUD_STORAGE_KEYS.sets, READERS.sets, next.map(storedSet))

  return {
    paces,
    savePace: (wordId, pace): void => {
      note(
        READ_ALOUD_STORAGE_KEYS.paces,
        READERS.paces,
        withRep(paces(), wordId, pace)
      )
    },
    prunePaces: (wordIds): void => {
      note(
        READ_ALOUD_STORAGE_KEYS.paces,
        READERS.paces,
        prunePaceBook(paces(), wordIds)
      )
    },
    record,
    count: (event, day): PracticeRecord => {
      const next =
        event.type === "rep"
          ? addRep(record(), day, event.creditMs)
          : addSet(record(), day)
      note(READ_ALOUD_STORAGE_KEYS.record, READERS.record, next)
      return next
    },
    progress: (level, deckId): SetProgress | null => {
      const kept = read(
        READ_ALOUD_STORAGE_KEYS.progress,
        READERS.progress,
        null
      )
      return kept !== null && kept.level === level && kept.deck === deckId
        ? kept.progress
        : null
    },
    saveProgress: (level, deckId, progress): void => {
      note(
        READ_ALOUD_STORAGE_KEYS.progress,
        READERS.progress,
        progress && progress.queue.length > 0
          ? { version: 1, level, deck: deckId, progress }
          : null
      )
    },
    sets,
    saveSets: (next): boolean => saveSets(next),
    keptWords: (): Array<ReadAloudWord> =>
      read(READ_ALOUD_STORAGE_KEYS.keptWords, READERS.keptWords, []),
    saveSetsKeepingWords: (next, words): boolean =>
      write(READ_ALOUD_STORAGE_KEYS.keptWords, READERS.keptWords, words) &&
      saveSets(next),
    atHome: (): ((set: AddedSet) => HomeHolds) => {
      const holds = entriesAtHome()
      return (set) => holds(setEntry(set))
    },
    feedback: (): ReadAloudFeedback | null =>
      read(READ_ALOUD_STORAGE_KEYS.feedback, READERS.feedback, null),
    saveFeedback: (feedback): boolean =>
      write(
        READ_ALOUD_STORAGE_KEYS.feedback,
        READERS.feedback,
        storedFeedback(feedback)
      ),
    tally,
    saveTally,
    tallyCleared: clearedAt,
    joinPaces: (home): Joined<PaceBook> => {
      const mine = paces()
      const joined = Object.entries(home).reduce<PaceBook>(
        (book, [wordId, pace]) => withPace(book, wordId, pace),
        mine
      )
      return {
        value: joined,
        isKept:
          isSame(joined, mine) ||
          write(READ_ALOUD_STORAGE_KEYS.paces, READERS.paces, joined),
      }
    },
    joinTally: (home, cleared): Joined<Tally> => {
      const at = laterOf(clearedAt(), cleared)
      const isClearKept =
        at === clearedAt() ||
        write(READ_ALOUD_STORAGE_KEYS.tallyCleared, READERS.tallyCleared, {
          clearedAt: at,
        })
      const kept = read(
        READ_ALOUD_STORAGE_KEYS.tally,
        READERS.tally,
        emptyTally()
      )
      const joined = joinTally(kept, home, at)
      return {
        value: joined,
        isKept: (isSame(joined, kept) || saveTally(joined)) && isClearKept,
      }
    },
    clearTally: (now): boolean => {
      const at = laterOf(clearedAt(), clearsAt(tally(), now))
      const isKept = write(
        READ_ALOUD_STORAGE_KEYS.tallyCleared,
        READERS.tallyCleared,
        { clearedAt: at }
      )
      // The rows are gone by that alone; dropping them only makes room.
      if (isKept) saveTally(emptyTally())
      return isKept
    },
  }
}

/** The word sets on this phone, as My data reads them (MD7). */
export type PhoneWordSets = {
  /** Every set kept, with what home holds of each. */
  readonly list: () => WordSetsList
}

/**
 * This phone's word sets, through the read-aloud store. `atHome` answers
 * whether home holds an entry as it is, asked for once per list.
 */
export function phoneWordSets(
  atHome: KoreanAtHome["entries"],
  storage: KeyedStorage | null = localStorageOrNull()
): PhoneWordSets {
  const store = createReadAloudStore(storage, atHome)
  return {
    list: (): WordSetsList =>
      wordSetsList(store.sets(), store.atHome(), store.keptWords()),
  }
}

/**
 * The practice record as kept, for the learner's own export (Def. 7.2,
 * Rem. 7.5). It names no item and carries no outcome (Def. 6.6).
 */
export const readAloudPracticeRecord = (): PracticeRecord =>
  createReadAloudStore().record()

/** What the learner last said at the end of a sitting, for the export. */
export const readAloudFeedbackForExport = (): ReadAloudFeedback | null =>
  createReadAloudStore().feedback()

/** Which of home's Korean kinds a read-aloud entry is (paulgsc/server `korean_repo::Kind`). */
type KoreanKind = "set" | "pace" | "tally" | "record" | "progress" | "feedback"

/** One entry of home's Korean record: its kind, its key there, and its body as kept here. */
export type KoreanEntry = {
  readonly kind: KoreanKind
  readonly key: string
  readonly body: unknown
}

/** The key of the read-aloud store's single documents (record, progress, feedback). */
const SINGLE_DOCUMENT = "phone"

/**
 * A single document this phone kept and has since cleared (a set finished,
 * the last answer taken back), as home keeps it: home takes an object, and
 * an entry left out would leave home holding the document as it was.
 */
const CLEARED = { version: 1, cleared: true } as const

/**
 * Whether this phone cleared `key`: a cleared document is kept as the text
 * `null`. One never kept has no text, and one this build cannot read keeps
 * its own bytes, so neither reads as cleared and home's copy stands.
 */
function clearedHere(storage: KeyedStorage | null, key: string): boolean {
  try {
    return storage?.getItem(key)?.trim() === "null"
  } catch {
    return false
  }
}

/** The key a clear is kept under among home's tally rows: a row's own always has a `:` in it. */
const TALLY_CLEARED = "cleared"

export const paceEntry = ([wordId, pace]: [
  string,
  PaceEntry,
]): KoreanEntry => ({
  kind: "pace",
  key: plainKey(wordId),
  body: { wordId, ...pace },
})

export const rowEntry = ([sentence, row]: [string, TallyRow]): KoreanEntry => ({
  kind: "tally",
  key: plainKey(sentence),
  body: { sentence, ...row },
})

/**
 * A row a clear made elsewhere takes from this phone, as home keeps it
 * before it goes: under a key no row's own can be (`plainKey` writes a `~`
 * as its code), and naming no `sentence`, so it never stands in place of a
 * row begun since and no phone reads it back.
 */
export const cutEntry = (
  [sentence, row]: [string, TallyRow],
  cutAt: string
): KoreanEntry => ({
  kind: "tally",
  key: `~cut~${plainKey(sentence)}`,
  body: { cut: sentence, cutAt, ...row },
})

export const clearedEntry = (clearedAt: string | null): Array<KoreanEntry> =>
  clearedAt === null
    ? []
    : [{ kind: "tally", key: TALLY_CLEARED, body: { clearedAt } }]

/** The single document `body` under `kind`, `CLEARED` once it was kept and cleared, or none. */
function singleDocument(
  kind: "progress" | "feedback",
  body: unknown,
  cleared: boolean
): Array<KoreanEntry> {
  if (body !== null) return [{ kind, key: SINGLE_DOCUMENT, body }]
  return cleared ? [{ kind, key: SINGLE_DOCUMENT, body: CLEARED }] : []
}

/**
 * `id` as a key home takes (letters, digits, `.`, `_`, `-` and `~`; not
 * starting `.` or `http`, not ending `.json`), one to one: any other
 * character, and `~` itself, is written `~<hex>~`, and a key that would
 * start or end as home refuses is marked `~p~` before or `~s~` after. An id
 * of letters, digits, `.`, `_` and `-` alone is its own key.
 */
export function plainKey(id: string): string {
  const escaped = Array.from(id, (char) =>
    /^[\w.-]$/.test(char)
      ? char
      : `~${(char.codePointAt(0) ?? 0).toString(16)}~`
  ).join("")
  const lead = /^(\.|http)/.test(escaped) || escaped === "" ? "~p~" : ""
  const tail = /\.json$/i.test(escaped) ? "~s~" : ""
  return `${lead}${escaped}${tail}`
}

/**
 * Everything the read-aloud store keeps, as entries of home's Korean record
 * (KO-HOME KH3, #2103): each word set by its deck, each word's pace, each
 * sentence's tally row, and the practice record, the set left unfinished and
 * the last answers as single documents. Each body is what this phone keeps,
 * in the form it keeps it; a single document kept and since cleared is
 * `CLEARED`. Read only.
 */
export function readAloudForHome(
  storage: KeyedStorage | null = localStorageOrNull()
): Array<KoreanEntry> {
  const store = createReadAloudStore(storage)
  const progress = openKept(
    storage,
    READ_ALOUD_STORAGE_KEYS.progress,
    READERS.progress,
    null
  ).value
  const feedback = storedFeedback(store.feedback())
  const record = store.record()
  return [
    ...store.sets().map(setEntry),
    ...Object.entries(store.paces()).map(paceEntry),
    ...clearedEntry(store.tallyCleared()),
    ...Object.entries(store.tally()).map(rowEntry),
    ...(record.days.length > 0
      ? [{ kind: "record", key: SINGLE_DOCUMENT, body: record } as const]
      : []),
    ...singleDocument(
      "progress",
      progress,
      clearedHere(storage, READ_ALOUD_STORAGE_KEYS.progress)
    ),
    ...singleDocument(
      "feedback",
      feedback,
      clearedHere(storage, READ_ALOUD_STORAGE_KEYS.feedback)
    ),
  ]
}
