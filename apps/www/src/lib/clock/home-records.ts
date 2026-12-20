/**
 * Clock's records as home holds them from every phone paired to it, the
 * first member of the home-owned kinds read back as a copy (HOME-STATE HS1,
 * #4050; `lib/home-link/kinds`' `clock`, over `lib/home-link/home-copy`):
 * the mode marked on one phone, its check-ins, plans, tunes and signals,
 * read on the other, so what Clock shows is home's record and not one
 * phone's. Asked of home each time a Clock screen opens, the day turns, the
 * time zone changes or the app comes back to the front
 * (`refreshHomeRecords`), one read at a time, and kept on the phone, so a
 * screen opened away from home shows what home last gave.
 *
 * The copy holds only what this phone lacks: never its own records, nor a
 * stretch another phone sensed of its own place (its link to home), which
 * stays with that phone (`kinds`' `stays`, C2533). The first read reaches back to the
 * day Clock began (`CLOCK_BEGAN`), a page of days at a time; each later one
 * from a week before the last day read, each through `AHEAD` days on, so what a phone
 * kept while it was away reaches the other once it sends it. `fold` lays
 * the copy beside the phone's own records (`homeRecords`).
 *
 * TP1 (promise, Change-Kind: defect, #4048):
 * - Claim: a Clock record another phone sent home reaches this phone's
 *   screens the next time a Clock screen opens or the app comes back to
 *   the front with home answering, and a Jobs event another phone sent home
 *   reaches this phone's record in the next exchange with home
 *   (`lib/jobs/home`), which runs at the same moments; neither phone's own
 *   records are let go or rewritten for it, and what only means something
 *   on the phone that made it (a stretch it sensed; a Jobs share, counted
 *   by place in its own log) never counts as this phone's.
 * - Family: which phone wrote it (this one, another, both, one reset) ×
 *   which phone reads × the order of writes and reads (written before or
 *   after the reader's last read, read twice, two reads asked at once) × a
 *   phone offline then back (its records sent later, about days the reader
 *   already read) × what the record is (one either phone takes as its own;
 *   one that stays with its phone: a sensed stretch, a Jobs share and its
 *   arrival; two sayings of one minute and order, one on each phone) × the pairing (one home; still being read as the app starts;
 *   unpaired; paired again, with another home, a reset one, or after the
 *   account was deleted).
 * - Tolerance: a Clock record about a day more than a week before the
 *   reader's last read, sent home only after that read, reaches it on a
 *   phone that reads from the start again (a reset one), not on this one;
 *   one about a day more than `AHEAD` days off reaches it as the day nears.
 *   Two sayings of one minute and order, one made on each phone before
 *   either read the other: a correction resolves to the saying of its own
 *   origin, so one phone correcting the other's lands on its own; a reset
 *   phone, holding both from home, takes the lowest record id, which can
 *   differ from what the two phones show; a correction whose own-origin
 *   saying this phone doesn't hold (its day outside what this phone has
 *   read) falls back to the saying this phone does hold at that place, so
 *   one phone's correction can hide the other's saying there; and the
 *   editor's preview of either treats both as one line (`fold`'s
 *   `placeOf`), until a correction names its saying by record (#4062).
 *   Past `HOME_COPY_MAX_BYTES`, the records about the oldest days go from
 *   this copy; home and the phone that made them still hold them. A reset
 *   phone's own sensed stretches stay on home, as another phone's would.
 * - Proof: `__tests__/two-phones.test.ts`: two phones, each its own
 *   storage and its own link, against one home, in each order of writes and
 *   reads, one offline then back, two reads asked at once, a sensed stretch,
 *   a reset phone, and the pairing changing under a copy;
 *   `lib/home-link/__tests__/home-copy.test.ts`: a read asked before the
 *   pairing is known, and an answer heard after it changed; and `lib/jobs/__tests__/home.test.ts`, "TP1: two
 *   phones on one home", in each order of A's record and exchange and B's
 *   exchange, A's share crossing to B, and a reset phone.
 */
import { isRecord, localStorageOrNull } from "@some-ui/core-utils"
import { z } from "zod"

import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { clockRecords } from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { homeLink, pairing } from "@/lib/home-link"
import { askClockRecords } from "@/lib/home-link/clock-read"
import type { CopySpec, Held, HomeCopy } from "@/lib/home-link/home-copy"
import { homeCopy, isHeld } from "@/lib/home-link/home-copy"

/** 2026-11-01, before Clock's first record (#3705): where a first read starts. */
export const CLOCK_BEGAN: Day = 1035

/** The most days home gives in one answer (paulgsc/server `clock_repo::MAX_RANGE_DAYS`). */
export const DAYS_A_PAGE = 62

/** How far before the last day read a later read starts again: a week, and tomorrow. */
const READ_AGAIN = 9

/**
 * How far ahead a read reaches: a shift or an appointment is kept about the
 * day it falls on, which Clock's facts show weeks ahead. With `READ_AGAIN`,
 * a read the day after the last is one page.
 */
const AHEAD = DAYS_A_PAGE - READ_AGAIN - 1

/**
 * The most this copy keeps, as JSON: about four thousand records, a few
 * months of another phone's. It shares the page's storage with Clock's own
 * record, which it must never crowd out.
 */
const HOME_COPY_MAX_BYTES = 1024 * 1024

/** A page of days to ask: `from` to `until`, exclusive. */
type Page = readonly [from: Day, until: Day]

/**
 * The pages to ask, oldest first: from a week before the last day a read
 * reached (`through`, never past the day it ran) to `AHEAD` days on, so a
 * fact another phone kept about a coming day shows too.
 */
export function pagesOf(through: Day | null, today: Day): ReadonlyArray<Page> {
  const until = today + AHEAD
  const from =
    through === null
      ? CLOCK_BEGAN
      : Math.max(CLOCK_BEGAN, Math.min(through, today) - READ_AGAIN)
  const pages: Array<Page> = []
  for (let at = Math.min(from, until - 1); at < until; at += DAYS_A_PAGE)
    pages.push([at, Math.min(at + DAYS_A_PAGE, until)])
  return pages
}

/**
 * How a mode record came, when another phone's copy takes it as Clock's
 * (C2533): said on the dial, or the car's Bluetooth, which senses the owner
 * in their car whichever phone heard it. A stretch a phone sensed of its own
 * place (its link to home: a phone left at home says nothing of the owner)
 * stays with that phone, and so does one by a sensor this build doesn't know.
 */
const CROSSES: ReadonlySet<unknown> = new Set(["dial", "bluetooth"])

/** Whether another phone's copy takes `record` as Clock's (`kinds`' `stays`). */
const takenAcross = (record: Held): boolean =>
  record.kind !== "mode" ||
  !isRecord(record.body) ||
  CROSSES.has(record.body.via)

/** Home's answer as what it holds, each kept as home gave it. */
const ANSWER = z
  .object({ records: z.array(z.unknown()) })
  .transform((body): ReadonlyArray<Held> => body.records.filter(isHeld))

/** Clock's copy over `ports`: what the app uses, and what a test hands in. */
export function clockCopy(
  ports: Pick<
    CopySpec<Page, Day>,
    "key" | "ask" | "own" | "storage" | "inFront" | "pairing" | "watchPairing"
  > & {
    readonly today: () => Day
  }
): HomeCopy {
  return homeCopy<Page, Day>({
    ...ports,
    pages: (through) => pagesOf(through, ports.today()),
    // A read reaches no further than the day it ran: a coming day is read
    // again until it has come.
    through: ([, until], was) =>
      Math.max(was ?? 0, Math.min(until, ports.today())),
    answer: ANSWER,
    takes: takenAcross,
    // A record with no day this build reads goes last, as the newest.
    order: (r) => (typeof r.day === "number" ? r.day : Number.MAX_SAFE_INTEGER),
    maxBytes: HOME_COPY_MAX_BYTES,
    readThrough: (v) => (typeof v === "number" ? v : null),
  })
}

/** Clock's records in a copy that this build reads; the rest wait there for a build that does. */
export const clockRecordsIn = (
  held: ReadonlyArray<Held>
): ReadonlyArray<ClockRecord> => held.filter(isClockRecord)

/** What a build before HS1 kept of home's signals alone: this copy holds them now. */
const RETIRED_KEY = "some-ui:clock-signals-heard"
localStorageOrNull()?.removeItem(RETIRED_KEY)

const home = clockCopy({
  key: "some-ui:clock-home-copy",
  storage: localStorageOrNull,
  ask: ([from, until]) => askClockRecords(from, until),
  own: () => new Set(clockRecords().map((r) => r.id)),
  today: () => dayOf(minuteOf(new Date())),
  inFront: () =>
    typeof document === "undefined" || document.visibilityState === "visible",
  pairing: () => pairing(),
  watchPairing: (listener) => homeLink().subscribe(listener),
})

let seen: ReadonlyArray<Held> | null = null
let records: ReadonlyArray<ClockRecord> = []

/** Every record home last gave that this phone lacks and reads, from every phone. */
export function homeRecords(): ReadonlyArray<ClockRecord> {
  const held = home.held()
  if (held !== seen) {
    seen = held
    records = clockRecordsIn(held)
  }
  return records
}

export const subscribeHomeRecords = home.subscribe

/** Asks home for what it holds since the last read and keeps what this phone lacks (TP1). */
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
