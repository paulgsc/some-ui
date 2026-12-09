/**
 * Which rows of a day said the owner kept (CLK9): one mark per row kept, by
 * the take it was heard from and home's id for the row, so a sheet opened
 * again offers only the rest. An append-only list in the page's storage
 * (`appendList`), capped as Clock's records are: a row is kept as a record
 * first, so there are never more marks than records. A mark lost (another
 * phone, cleared storage) offers its row again; nothing kept is touched.
 */
import { createListeners, isRecord } from "@some-ui/core-utils"

import { appendList } from "@/lib/bounded-list"
import { CLOCK_RECORDS_MAX } from "@/lib/clock/records"

type Mark = { readonly take: string; readonly row: string }

const isMark = (value: unknown): value is Mark =>
  isRecord(value) &&
  typeof value.take === "string" &&
  typeof value.row === "string"

const list = appendList("some-ui:clock-heard-kept", CLOCK_RECORDS_MAX, isMark)
const listeners = createListeners()
let snapshot: ReadonlyArray<Mark> | null = null

const marks = (): ReadonlyArray<Mark> => {
  snapshot ??= list.read()
  return snapshot
}

/** Every mark, oldest first: the same array until one is added. */
export const heardKept = marks

export const subscribeHeardKept = listeners.add

/** The rows of take `take` already kept, by home's id for each. */
export function keptRows(
  all: ReadonlyArray<Mark>,
  take: string
): ReadonlySet<string> {
  return new Set(all.filter((m) => m.take === take).map((m) => m.row))
}

/** Marks row `row` of take `take` kept; a mark not kept only offers the row again. */
export function markKept(take: string, row: string): void {
  list.append({ take, row })
  snapshot = null
  listeners.notify()
}
