/**
 * Clock's records on this phone (#3705, CLK2): an append-only list in the
 * page's storage (`appendList`), each record added once and never rewritten
 * or let go. Home keeps a copy of each (`lib/home-link/clock`). The viewer
 * build's in-memory storage holds it there, so nothing is kept or sent.
 */
import {
  assertNever,
  canonicalJson,
  createListeners,
} from "@some-ui/core-utils"

import type { Appended } from "@/lib/bounded-list"
import { appendList } from "@/lib/bounded-list"
import type { ClockRecord } from "@/lib/clock/record"
import { bytesOf, HOME_RECORD_BYTES, isClockRecord } from "@/lib/clock/record"

/** Where this phone keeps them: the page's storage, one JSON list. */
export const CLOCK_RECORDS_KEY = "some-ui:clock-records"

/**
 * How many this phone keeps. About forty a day fill it in some eight months;
 * past it a new record is refused (`full`), never made room for.
 */
export const CLOCK_RECORDS_MAX = 10_000

/**
 * The most characters a note, or the why of a skip, holds: the field takes no
 * more (CLK3), and a longer one is not kept. A plan's labels carry at most
 * the start of a note (`plan.ts`), so a day's plan stays under home's cap.
 */
export const CLOCK_NOTE_MAX = 1_000

/** `text` with each lone surrogate (a character cut in half) made U+FFFD, as home can store it. */
const wellFormed = (text: string): string =>
  text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD"
  )

/** `value` with every string in it well formed, read back as JSON. */
const wellFormedAll = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_, v: unknown) =>
      typeof v === "string" ? wellFormed(v) : v
    )
  )

/** Each piece of free text a record carries. */
function freeText(record: ClockRecord): ReadonlyArray<string> {
  switch (record.kind) {
    case "check-in": {
      return record.body.note === undefined ? [] : [record.body.note]
    }
    case "skip": {
      return [record.body.why]
    }
    case "event": {
      return [record.body.note]
    }
    case "step": {
      return record.body.why === undefined ? [] : [record.body.why]
    }
    case "mode":
    case "shift":
    case "dropped":
    case "plan":
    case "tune":
    case "answer":
    case "alarm":
    case "usage":
    case "offer":
    case "modes": {
      // A tree's names are the owner's words, each at most `WORD_MAX` (`isClockRecord`).
      return []
    }
    default: {
      return assertNever(record)
    }
  }
}

const list = appendList(
  CLOCK_RECORDS_KEY,
  CLOCK_RECORDS_MAX,
  isClockRecord,
  // None is ever let go, so any the list lacks comes back (UR1).
  {
    id: ({ id }) => id,
    at: ({ recordedAt }) => Date.parse(recordedAt),
    fromCopy: () => true,
  }
)
const listeners = createListeners()
let snapshot: ReadonlyArray<ClockRecord> | null = null

/** Every record, oldest first: the same array until one is added. */
export function clockRecords(): ReadonlyArray<ClockRecord> {
  snapshot ??= list.read()
  return snapshot
}

export const subscribeClockRecords = listeners.add

/**
 * Every record as the page's storage holds them now, not as this page last
 * read them: another tab may have written since. Readers are told when they
 * changed, so a screen open on them shows what is kept.
 */
export function clockRecordsAfresh(): ReadonlyArray<ClockRecord> {
  const was = snapshot
  snapshot = null
  const now = clockRecords()
  // Another tab may have replaced records as well as added them: a change
  // shows in the count or the newest, without reading every record twice.
  if (
    was !== null &&
    (was.length !== now.length || was.at(-1)?.id !== now.at(-1)?.id)
  )
    listeners.notify()
  return now
}

/**
 * Keeps `record`, its text made well formed first. An id already kept is kept
 * already: it is not added twice, and a different record under it is refused
 * (`taken`). One that would not read back as a record (`isClockRecord`) is
 * refused (`malformed`), and one home would refuse for its size (`too-long`):
 * each rather than kept and then lost, or never taken by home.
 */
export function keepClockRecord(
  given: ClockRecord
): Appended | "taken" | "malformed" | "too-long" {
  const record = wellFormedAll(given)
  if (!isClockRecord(record)) return "malformed"
  if (
    freeText(record).some((text) => text.length > CLOCK_NOTE_MAX) ||
    bytesOf(record) > HOME_RECORD_BYTES
  )
    return "too-long"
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
