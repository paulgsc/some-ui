/**
 * Clock's records on this phone (#3705, CLK2): an append-only list in the
 * page's storage (`appendList`), each record added once and never rewritten
 * or let go. Home keeps a copy of each (`lib/home-link/clock`). The viewer
 * build's in-memory storage holds it there, so nothing is kept or sent.
 */
import { canonicalJson, createListeners } from "@some-ui/core-utils"

import type { Appended } from "@/lib/bounded-list"
import { appendList } from "@/lib/bounded-list"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"

const CLOCK_RECORDS_KEY = "some-ui:clock-records"

/**
 * How many this phone keeps. About forty a day fill it in some eight months;
 * past it a new record is refused (`full`), never made room for.
 */
export const CLOCK_RECORDS_MAX = 10_000

const list = appendList(CLOCK_RECORDS_KEY, CLOCK_RECORDS_MAX, isClockRecord)
const listeners = createListeners()
let snapshot: ReadonlyArray<ClockRecord> | null = null

/** Every record, oldest first: the same array until one is added. */
export function clockRecords(): ReadonlyArray<ClockRecord> {
  snapshot ??= list.read()
  return snapshot
}

export const subscribeClockRecords = listeners.add

/**
 * Keeps `record`. An id already kept is kept already: it is not added twice,
 * and a different record under it is refused (`taken`). One that would not
 * read back as a record (`isClockRecord`) is refused (`malformed`) rather
 * than kept and then lost to the next read.
 */
export function keepClockRecord(
  record: ClockRecord
): Appended | "taken" | "malformed" {
  if (!isClockRecord(record)) return "malformed"
  // Read afresh: another tab, or a test, may have written since the snapshot.
  snapshot = null
  const same = clockRecords().find((r) => r.id === record.id)
  if (same !== undefined)
    return canonicalJson(same) === canonicalJson(record) ? "kept" : "taken"
  const kept = list.append(record)
  snapshot = null
  if (kept === "kept") listeners.notify()
  return kept
}
