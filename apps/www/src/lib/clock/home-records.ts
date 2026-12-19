/**
 * Every Clock record home holds, from every phone paired to it (TP1, #4048):
 * the mode marked on one phone, its check-ins, plans, tunes and signals,
 * read on the other, so what Clock shows is home's record and not one
 * phone's. Asked of home each time a Clock screen opens, the day turns, the
 * time zone changes or the app comes back to the front
 * (`refreshHomeRecords`), and kept on the phone, so a screen opened away
 * from home shows what home last gave.
 *
 * What home gives is added to what was kept, by record id, and nothing kept
 * is let go for a later answer that lacks it: a record is never edited
 * (`./record`), so the same id is the same record, and union is the same
 * whichever answer lands first. The first read reaches back to the day
 * Clock began (`CLOCK_BEGAN`), a page of days at a time; each later one
 * from a week before the last day read through tomorrow, so what a phone
 * kept while it was away reaches the other once it sends it. An answer home
 * doesn't give (not paired, away, busy, a refusal) or one that doesn't read
 * ends the read there, and the next one starts where it ended. They are
 * home's copies: the phone's own list (`./records`) is the record, and
 * `fold` lays these beside it by id.
 *
 * TP1 (promise, Change-Kind: defect, #4048):
 * - Claim: a Clock record another phone sent home reaches this phone's
 *   screens the next time a Clock screen opens or the app comes back to
 *   the front with home answering, and a Jobs event another phone sent home
 *   reaches this phone's record in the next exchange with home
 *   (`lib/jobs/home`), which runs at the same moments; neither phone's own
 *   records are let go for it.
 * - Family: which phone wrote it (this one, another, both, one reset) ×
 *   which phone reads × the order of writes and reads (written before or
 *   after the reader's last read, read twice, two reads in flight) × a
 *   phone offline then back (its records sent later, about days the reader
 *   already read).
 * - Tolerance: a record about a day more than a week before the reader's
 *   last read, sent home only after that read, reaches it on a phone
 *   that reads from the start again (a reset one), not on this one. Past
 *   `HOME_RECORDS_MAX`, the records about the oldest days are let go from
 *   this copy; home and the phone that made them still hold them.
 * - Proof: `__tests__/two-phones.test.ts`: two phones, each its own
 *   storage and its own link, against one home, in each order of writes and
 *   reads, one offline then back, two reads in flight and a reset one; and
 *   `lib/jobs/__tests__/home.test.ts`, "TP1: two phones on one home", in
 *   each order of A's record and exchange and B's exchange, and a reset one.
 */
import type { KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  createListeners,
  isRecord,
  jsonOf,
  localStorageOrNull,
  onJson,
  openKept,
  writeKept,
} from "@some-ui/core-utils"

import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { CLOCK_RECORDS_MAX } from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { askClockRecords } from "@/lib/home-link/clock-read"
import type { Asked } from "@/lib/home-link/while-busy"

/** 2026-11-01, before Clock's first record (#3705): where a first read starts. */
export const CLOCK_BEGAN: Day = 1035

/** The most days home gives in one answer (paulgsc/server `clock_repo::MAX_RANGE_DAYS`). */
export const DAYS_A_PAGE = 62

/** How far before the last day read a later read starts again: a week, and tomorrow. */
const READ_AGAIN = 9

/** The most kept here: two phones' worth of each one's own cap. */
const HOME_RECORDS_MAX = 2 * CLOCK_RECORDS_MAX

/** What home last gave: its records, and the day after the last one read (null before a read). */
export type HomeRecords = {
  readonly records: ReadonlyArray<ClockRecord>
  readonly until: Day | null
}

export const NO_HOME_RECORDS: HomeRecords = { records: [], until: null }

/** The pages of days to ask, oldest first: from where the last read leaves off to the day after tomorrow. */
export function pagesOf(
  kept: HomeRecords,
  today: Day
): ReadonlyArray<readonly [from: Day, until: Day]> {
  const until = today + 2
  const from =
    kept.until === null
      ? CLOCK_BEGAN
      : Math.max(CLOCK_BEGAN, Math.min(kept.until, until) - READ_AGAIN)
  const pages: Array<readonly [Day, Day]> = []
  for (let at = Math.min(from, until - 1); at < until; at += DAYS_A_PAGE)
    pages.push([at, Math.min(at + DAYS_A_PAGE, until)])
  return pages
}

/**
 * `kept` with `page`'s records it lacks added by id, read through `until`.
 * The oldest days go past `HOME_RECORDS_MAX`. The same `kept` when nothing
 * moved.
 */
export function withPage(
  kept: HomeRecords,
  page: ReadonlyArray<ClockRecord>,
  until: Day
): HomeRecords {
  const ids = new Set(kept.records.map((r) => r.id))
  const lacking = page.filter((r) => {
    if (ids.has(r.id)) return false
    ids.add(r.id)
    return true
  })
  const read = Math.max(kept.until ?? until, until)
  if (lacking.length === 0 && read === kept.until) return kept
  const all = [...kept.records, ...lacking]
  const records =
    all.length <= HOME_RECORDS_MAX
      ? all
      : [...all]
          .sort((a, b) => b.day - a.day)
          .slice(0, HOME_RECORDS_MAX)
          .sort((a, b) => all.indexOf(a) - all.indexOf(b))
  return { records, until: read }
}

/** Home's answer as records, those this build reads; null when it isn't one. */
function recordsOf(body: unknown): ReadonlyArray<ClockRecord> | null {
  return isRecord(body) && Array.isArray(body.records)
    ? body.records.filter(isClockRecord)
    : null
}

/** The kept value read back, salvaging what reads. */
const read = onJson((value): Salvaged<HomeRecords> | null => {
  if (!isRecord(value) || !Array.isArray(value.records)) return null
  const records = value.records.filter(isClockRecord)
  const until = typeof value.until === "number" ? value.until : null
  return {
    value: { records, until },
    whole: records.length === value.records.length,
  }
})

export type HomeRecordsPorts = {
  readonly storage: () => KeyedStorage | null
  readonly ask: (from: Day, until: Day) => Promise<Asked>
  readonly today: () => Day
}

export type HomeRecordsKept = {
  /** What home last gave, or none before a read. */
  readonly value: () => HomeRecords
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home for each page from where the last read left off, as above. */
  readonly refresh: () => Promise<void>
}

/** Home's records kept under `key`, over `ports`. */
export function homeRecordsKept(
  key: string,
  ports: HomeRecordsPorts
): HomeRecordsKept {
  const listeners = createListeners()
  let kept: HomeRecords | null = null
  const value = (): HomeRecords => {
    kept ??= openKept(ports.storage(), key, read, NO_HOME_RECORDS).value
    return kept
  }
  const refresh = async (): Promise<void> => {
    for (const [from, until] of pagesOf(value(), ports.today())) {
      const asked = await ports.ask(from, until)
      if (asked.kind !== "answered" || asked.answer.status !== 200) return
      const page = recordsOf(jsonOf(asked.answer.body))
      if (page === null) return
      // Read again now: another ask may have added since this one went.
      const was = value()
      const next = withPage(was, page, until)
      if (next === was) continue
      writeKept(ports.storage(), key, next, read)
      kept = next
      listeners.notify()
    }
  }
  return { value, subscribe: listeners.add, refresh }
}

const home = homeRecordsKept("some-ui:clock-home-records", {
  storage: localStorageOrNull,
  ask: askClockRecords,
  today: () => dayOf(minuteOf(new Date())),
})

/** Every record home last gave, from every phone, this one's among them. */
export const homeRecords = (): ReadonlyArray<ClockRecord> =>
  home.value().records

export const subscribeHomeRecords = home.subscribe

/** Asks home for what it holds since the last read and keeps it (TP1). */
export const refreshHomeRecords = home.refresh

/**
 * The app coming back to the front, for what a Clock screen reads of home
 * when it shows again (TP1); not called for the state it is in now.
 */
export function onFront(
  listener: () => void,
  doc: Document = document
): () => void {
  const changed = (): void => {
    if (doc.visibilityState === "visible") listener()
  }
  doc.addEventListener("visibilitychange", changed)
  return () => doc.removeEventListener("visibilitychange", changed)
}
