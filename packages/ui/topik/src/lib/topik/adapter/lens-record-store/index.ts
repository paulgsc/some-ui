/**
 * The grammar-lens record on the device (adaptive-learning canon Rem. 4.18,
 * Rem. 7.5): entries from `lens/record`, at most a thousand, an offline set
 * (HF5, #2180). Each goes home (www's drain, to home's Korean record as
 * `lens`), and nothing here lets an entry go before home holds it: no age,
 * and an export is a copy that lets none go (LG1). At the bound a new entry
 * makes room by letting go the oldest home holds as it is (`KoreanAtHome`,
 * the host's); while home holds none, or that isn't known yet, it is not
 * kept, and `noRoom` says so, for the session to tell the learner. An entry written
 * again for the same item (its session, line and showing) replaces it: that
 * is the same item seen further, not more history. Kept only where the host
 * has the export to carry it (the phone app); nothing here reads it back but
 * that export and `noRoom`, and each write kept is told to those listening
 * (`onLensRecordWritten`), so the drain asks to send it.
 *
 * A failed write costs the next export that entry and nothing else
 * (Thm. 7.2), so it throws nothing (Prop. 7.2): a full quota, a private
 * window. `noRoom` says so instead, as it does for a record it cannot read.
 * Everything read is parsed; an entry that does not parse (another build's)
 * is left out of the export and kept as stored, and a record this build
 * cannot read at all is not written over.
 */

import type { Kept, KeyedStorage } from "@some-ui/core-utils"
import {
  localStorageOrNull,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"
import type { NoRoom } from "@some-ui/voice-capture"
import { noRoomWhile } from "@some-ui/voice-capture"
import type { KoreanAtHome } from "@topik/lib/topik/adapter/korean-at-home"
import { NOT_AT_HOME } from "@topik/lib/topik/adapter/korean-at-home"
import type { LensRecordEntry } from "@topik/lib/topik/read-aloud/lens/record"
import type { MistakeId } from "@topik/lib/topik/read-aloud/mistakes"
import { isMistakeId } from "@topik/lib/topik/read-aloud/mistakes"
import { z } from "zod"

export const LENS_RECORD_KEY = "topik:lens-record"

/** Rem. 4.18's bound: about seven hundred kilobytes of `localStorage`. */
export const LENS_RECORD_MAX = 1000

/** Those told of each entry the record keeps (www's drain, to send it). */
const written = new Set<() => void>()

/**
 * Calls `listener` after each write the record keeps, an entry added or
 * rewritten, in any store on this page. Returns an unsubscribe.
 */
export function onLensRecordWritten(listener: () => void): () => void {
  written.add(listener)
  return (): void => {
    written.delete(listener)
  }
}

/**
 * Why the record keeps no new entry: it is at its bound (`NoRoom`), or this
 * phone's storage refuses it (`notKept`), which home has no part in.
 */
export type LensRecordRefusal = NoRoom | "notKept"

export type LensRecordStore = {
  /**
   * Adds the entry, or replaces the one written for the same item; a new
   * entry is not kept once the record is full.
   */
  add: (entry: LensRecordEntry) => void
  /**
   * Why a new entry would not be kept, or null when it would: the record is
   * at its bound, or is one this build cannot write to, or the last write
   * failed.
   */
  noRoom: () => LensRecordRefusal | null
  /** Calls `listener` whenever what home holds of the record may have moved. */
  subscribe: (listener: () => void) => () => void
}

/** The record as the export writes it: each session's racing flag beside. */
export type LensRecordExport = {
  entries: Array<LensRecordEntry>
  sessions: Array<{ session: string; racing: boolean }>
}

const Mistake = z.custom<MistakeId>(
  (value) => typeof value === "string" && isMistakeId(value)
)
// Strict: an entry with a field this build does not know (another build's)
// does not parse, so it is never exported short of that field, nor let go.
const EntrySchema: z.ZodType<LensRecordEntry> = z.strictObject({
  session: z.string(),
  line: z.string(),
  closedAt: z.string(),
  cue: z.enum(["glyph", "audio", "both"]).nullable(),
  shownAt: z.string(),
  shape: z.enum(["pick", "judge-misform", "judge-authored"]),
  answer: z.string().nullable(),
  right: z.boolean(),
  expired: z.boolean(),
  shown: z.array(Mistake),
  chosen: Mistake.nullable(),
  answerMs: z.number().nullable(),
  rushed: z.boolean().nullable(),
  racing: z.boolean(),
  stepDown: z
    .strictObject({
      asked: z.array(
        z.strictObject({
          rung: z.number(),
          kind: z.enum(["tense", "subject", "object", "split", "verb"]),
          word: z.string().nullable(),
          answer: z.string(),
          right: z.boolean(),
        })
      ),
      end: z.enum(["right", "ran-out", "skipped", "expired", "left"]),
      floor: z.number().nullable(),
    })
    .nullable(),
  situation: z
    .strictObject({
      chosen: z.string().nullable(),
      intended: z.boolean().nullable(),
    })
    .nullable(),
  // Absent in entries written before takes were offered.
  take: z
    .strictObject({
      count: z.number(),
      lastMs: z.number(),
      heardFirst: z.boolean(),
    })
    .nullable()
    .default(null),
})

const DocumentSchema = z.object({
  version: z.literal(1),
  entries: z.array(z.unknown()),
})

const readDocument = readJson((value): Array<unknown> | null => {
  const document = DocumentSchema.safeParse(value)
  return document.success ? document.data.entries : null
})

/**
 * Every entry as stored, parsed or not. A record this build does not read
 * (a newer version, a damaged write) is copied aside first (`openKept`);
 * `writable` false when that could not be done, and nothing is written.
 */
function readStored(storage: KeyedStorage | null): Kept<Array<unknown>> {
  return openKept(storage, LENS_RECORD_KEY, readDocument, [])
}

const parsed = (stored: unknown): LensRecordEntry | null => {
  const entry = EntrySchema.safeParse(stored)
  return entry.success ? entry.data : null
}

const sameItem = (a: LensRecordEntry, b: LensRecordEntry): boolean =>
  a.session === b.session && a.line === b.line && a.shownAt === b.shownAt

/** Writes `entries` as the record; false if the storage would not. */
function writeStored(
  storage: KeyedStorage | null,
  entries: Array<unknown>
): boolean {
  // Quota, privacy mode: the export goes without the change.
  return writeKept(
    storage,
    LENS_RECORD_KEY,
    { version: 1, entries },
    readDocument
  )
}

/**
 * The stored entry a new one may replace at the bound: the earliest closed
 * of those home holds as they are (`held`); null while home holds none. An
 * entry this build cannot read is never one.
 */
function oldestHeld(
  stored: ReadonlyArray<unknown>,
  held: (entry: LensRecordEntry) => boolean
): unknown {
  let oldest: { stored: unknown; closedAt: string } | null = null
  for (const candidate of stored) {
    const entry = parsed(candidate)
    if (entry === null || !held(entry)) continue
    if (oldest === null || entry.closedAt < oldest.closedAt) {
      oldest = { stored: candidate, closedAt: entry.closedAt }
    }
  }
  return oldest === null ? null : oldest.stored
}

/** How many entries the record keeps now, against `LENS_RECORD_MAX`. */
export function lensRecordKept(
  storage: KeyedStorage | null = localStorageOrNull()
): number {
  return readStored(storage).value.length
}

export function createLensRecordStore(
  storage: KeyedStorage | null = localStorageOrNull(),
  home: Pick<KoreanAtHome, "lens" | "subscribe"> = NOT_AT_HOME
): LensRecordStore {
  // The last write the storage refused (quota, privacy mode), until one lands.
  let refused = false
  return {
    add: (entry): void => {
      const stored = readStored(storage)
      if (!stored.writable) return
      let kept = stored.value.filter((candidate) => {
        const earlier = parsed(candidate)
        return !earlier || !sameItem(earlier, entry)
      })
      if (kept.length >= LENS_RECORD_MAX) {
        const atHome = home.lens()
        const room = oldestHeld(kept, (e) => atHome(e) === "held")
        if (room === null) return
        kept = kept.filter((candidate) => candidate !== room)
      }
      refused = !writeStored(storage, [...kept, entry])
      if (refused) return
      for (const listener of written) listener()
    },
    noRoom: (): LensRecordRefusal | null => {
      const stored = readStored(storage)
      if (refused || !stored.writable) return "notKept"
      if (stored.value.length < LENS_RECORD_MAX) return null
      return noRoomWhile<LensRecordEntry>(
        (leaves) => oldestHeld(stored.value, leaves) !== null,
        home.lens()
      )
    },
    subscribe: home.subscribe,
  }
}

/** The record as kept, for the learner's own export (Rem. 4.18). */
export function lensRecordForExport(
  storage: KeyedStorage | null = localStorageOrNull()
): LensRecordExport {
  const entries = readStored(storage).value.flatMap((stored) => {
    const entry = parsed(stored)
    return entry ? [entry] : []
  })
  const sessions = [...new Set(entries.map((entry) => entry.session))]
  return {
    entries,
    sessions: sessions.map((session) => ({
      session,
      racing: entries.some(
        (entry) => entry.session === session && entry.racing
      ),
    })),
  }
}
