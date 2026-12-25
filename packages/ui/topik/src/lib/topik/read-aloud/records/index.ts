/**
 * What the read-aloud drill keeps between sittings: each word's pace, and
 * the practice record (adaptive-learning canon Cor. 4.6 (iii), Def. 6.6,
 * Prop. 6.4, Rem. 7.5).
 *
 * - The pace book holds one factor per word, keyed by the word's authored
 *   id. It is pacing and nothing more: read by nothing but the turn, never
 *   shown, and losing it costs the learner their pace and nothing else
 *   (Cor. 4.6 (iii)). It is bounded by the vocabulary the phone has been
 *   given (Rem. 7.5): a dropped word leaves only that it started over.
 * - The practice record holds, per recent day, the reps that ran to the end,
 *   the sets finished and the practice those reps are credited with, plus
 *   running totals of the same three. It names no item and carries no
 *   outcome (Def. 6.6), and it is bounded: sixty days and the totals
 *   (Rem. 7.5).
 *
 * Both are parsed, not trusted, on load: a malformed pace entry is dropped
 * on its own, and a malformed record is discarded whole, since a record
 * patched together from parts would show counts that never happened.
 */

import { dayOf, salvageEntries, type Salvaged } from "@some-ui/core-utils"
import { PACE_MAX, PACE_MIN } from "@topik/lib/topik/read-aloud/timing"
import { z } from "zod"

// PACE BOOK

export type PaceEntry = {
  /** Scales the word's turn (Cor. 4.6 (iii)). */
  factor: number
  /** How many times the word has run as a rep. Zero means first sight. */
  seen: number
  /**
   * How many times it started over, its set picked again without the word or
   * with another under its id; absent, none. What home or the other phone
   * keeps from before then is not this word's.
   */
  again?: number
}

export type PaceBook = Record<string, PaceEntry>

/** A record's own entry: an id such as `constructor` must not find `Object.prototype`'s. */
export const own = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined

/** A word's pace; first sight when the book has none. */
export const paceOf = (paces: PaceBook, wordId: string): PaceEntry =>
  own(paces, wordId) ?? { factor: 1, seen: 0 }

const PaceEntrySchema = z.object({
  factor: z.number().min(PACE_MIN).max(PACE_MAX),
  seen: z.number().int().min(0),
  again: z.number().int().min(1).optional(),
})

/**
 * The stored pace book, entry by entry (`whole` when every entry parsed), or
 * null for a value that is not one.
 */
export const readPaceBook: (raw: unknown) => Salvaged<PaceBook> | null =
  salvageEntries((entry) => {
    const checked = PaceEntrySchema.safeParse(entry)
    return checked.success ? checked.data : null
  })

/** A stored pace entry, or null for a value that is not one. */
export const readPaceEntry = (raw: unknown): PaceEntry | null =>
  PaceEntrySchema.safeParse(raw).data ?? null

/**
 * One word's pace as two phones kept it: the one that started over since,
 * then the one that ran more, then the slower. The same whichever is asked
 * first, and however often.
 */
export function joinPace(a: PaceEntry, b: PaceEntry): PaceEntry {
  const by =
    (a.again ?? 0) - (b.again ?? 0) || a.seen - b.seen || a.factor - b.factor
  return by < 0 ? b : a
}

/**
 * `book` after a rep left the word at `pace`, as the drill counts it. The
 * book may hold more reps than the drill began from, home's having joined it
 * since: the rep is one more than those. A word that started over since then
 * is another, and the rep is not of it.
 */
export function withRep(
  book: PaceBook,
  wordId: string,
  pace: PaceEntry
): PaceBook {
  const kept = own(book, wordId)
  if (!kept || (pace.again ?? 0) > (kept.again ?? 0))
    return { ...book, [wordId]: pace }
  if ((pace.again ?? 0) < (kept.again ?? 0)) return book
  const seen = Math.max(pace.seen, kept.seen + 1)
  return { ...book, [wordId]: { ...pace, seen } }
}

/** `book` with the word's pace joined with what it holds of it. */
export function withPace(
  book: PaceBook,
  wordId: string,
  pace: PaceEntry
): PaceBook {
  const kept = own(book, wordId)
  return { ...book, [wordId]: kept ? joinPace(kept, pace) : pace }
}

/**
 * The pace book after the vocabulary dropped every word but `wordIds`
 * (Rem. 7.5): each of the others is at first sight again, and says it
 * started over, so an older pace of it read back from home stays gone.
 */
export function prunePaceBook(
  book: PaceBook,
  wordIds: Iterable<string>
): PaceBook {
  const known = new Set(wordIds)
  return Object.fromEntries(
    Object.entries(book).map(([wordId, pace]) => [
      wordId,
      known.has(wordId)
        ? pace
        : { factor: 1, seen: 0, again: (pace.again ?? 0) + 1 },
    ])
  )
}

// PRACTICE RECORD

/** Days the record keeps; the totals keep everything (Rem. 7.5). */
export const RECORD_DAYS = 60

export type PracticeCounts = {
  /** Reps that ran every step to the end on screen (Prop. 6.4 (i)). */
  reps: number
  sets: number
  /** Nominal practice, credited per counted rep (Prop. 6.4 (iv)). */
  practiceMs: number
}

type PracticeDay = PracticeCounts & {
  /** The learner's local date, `YYYY-MM-DD`. */
  day: string
}

export type PracticeRecord = {
  version: 1
  /** Oldest first, at most `RECORD_DAYS`. */
  days: Array<PracticeDay>
  totals: PracticeCounts
}

const CountsShape = {
  reps: z.number().int().min(0),
  sets: z.number().int().min(0),
  practiceMs: z.number().min(0),
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

const PracticeRecordSchema = z.object({
  version: z.literal(1),
  days: z.array(z.object({ day: z.string().regex(DAY), ...CountsShape })),
  totals: z.object(CountsShape),
})

const ZERO: PracticeCounts = { reps: 0, sets: 0, practiceMs: 0 }

export const emptyRecord = (): PracticeRecord => ({
  version: 1,
  days: [],
  totals: { ...ZERO },
})

/** Days in order, the oldest dropped beyond `RECORD_DAYS`. */
const bounded = (days: Array<PracticeDay>): Array<PracticeDay> =>
  [...days]
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .slice(-RECORD_DAYS)

function add(
  record: PracticeRecord,
  day: string,
  delta: PracticeCounts
): PracticeRecord {
  const plus = (counts: PracticeCounts): PracticeCounts => ({
    reps: counts.reps + delta.reps,
    sets: counts.sets + delta.sets,
    practiceMs: counts.practiceMs + delta.practiceMs,
  })
  const existing = record.days.find((entry) => entry.day === day)
  const days = existing
    ? record.days.map((entry) =>
        entry.day === day ? { day, ...plus(entry) } : entry
      )
    : [...record.days, { day, ...plus(ZERO) }]
  return { version: 1, days: bounded(days), totals: plus(record.totals) }
}

/** One counted rep and the nominal practice it is credited with. */
export const addRep = (
  record: PracticeRecord,
  day: string,
  creditMs: number
): PracticeRecord =>
  add(record, day, { reps: 1, sets: 0, practiceMs: creditMs })

/** One finished set. */
export const addSet = (record: PracticeRecord, day: string): PracticeRecord =>
  add(record, day, { reps: 0, sets: 1, practiceMs: 0 })

/**
 * The counts of the `days` days ending on `today`, today included: what the
 * record shows for "today" and "this week". Counts only, never a rate
 * (Prop. 6.4 (iii)).
 */
export function recentCounts(
  record: PracticeRecord,
  today: string,
  days: number
): PracticeCounts {
  const [year, month, date] = today.split("-").map(Number)
  const first = dayOf(
    new Date(year ?? 0, (month ?? 1) - 1, (date ?? 1) - (days - 1))
  )
  return record.days
    .filter((entry) => entry.day >= first && entry.day <= today)
    .reduce(
      (sum, entry) => ({
        reps: sum.reps + entry.reps,
        sets: sum.sets + entry.sets,
        practiceMs: sum.practiceMs + entry.practiceMs,
      }),
      { ...ZERO }
    )
}

/** The stored record, or null for a value that is not one. */
export function readPracticeRecord(
  raw: unknown
): Salvaged<PracticeRecord> | null {
  const parsed = PracticeRecordSchema.safeParse(raw)
  if (!parsed.success) return null
  const days = parsed.data.days
  if (new Set(days.map((entry) => entry.day)).size !== days.length) {
    return null
  }
  return {
    value: { version: 1, days: bounded(days), totals: parsed.data.totals },
    whole: true,
  }
}
