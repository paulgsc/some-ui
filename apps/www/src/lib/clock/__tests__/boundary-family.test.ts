/**
 * RDB1 (#3946; C2320, C2322), over its family: an edit's preview names every
 * report whose shown run on Today the save changes, and agrees with Today
 * after the save, minute for minute. Each case goes through the real
 * pipeline, as the sheet saves it: records, `fold`, `changesOf`,
 * `recordsOf`, `fold` again, then Today's reading (`reviewEvidence`) minute
 * by minute.
 *
 * The family's dimensions: the report before (a drive, with its expected
 * end, or something else); the edited entry (a live report, or a span said
 * afterwards) and its old start; one more thing in its way (nothing,
 * another live start, a span said afterwards, a session the app recorded,
 * each before, at or after the old start, or a live start the same minute
 * as it); the edit's new start (more than a day before, before, at, inside
 * and after the old run, past the grace); and its end (ended, or still
 * going). The oracle reads every report, open or closed, directly, not
 * through the code's own comparison.
 *
 * Its budget (#3958): every test here stays well inside 5 s on a CI runner,
 * so the grids are sliced. A slice that grows past it splits again, every
 * case kept; the limit, this file's own below, is never raised.
 */
import { describe, expect, it, vi } from "vitest"

import type { Answer, Change, Shows } from "@/lib/clock/correct"
import {
  changesOf,
  keptEndOf,
  leavesGap,
  outcomeOf,
  recordsOf,
} from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { checkInRecord, modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { SEED_TREE } from "@/lib/clock/modes"
import type { Task } from "@/lib/clock/modes"
import type { Observed, World } from "@/lib/clock/observed"
import { liveFacts, observed } from "@/lib/clock/observed"
import type { ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { reviewEvidence } from "@/lib/clock/reporting"
import type { CheckIn, Kind, Minute, Recorded } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { at, world } from "./world"

vi.setConfig({ testTimeout: 5_000 })

const SAT = 5
const BASE = at(SAT, 8)
const NOW = BASE + 400

let n = 0
const stamp = (now: Minute): Stamp => ({
  id: `f${String(++n).padStart(6, "0")}`,
  at: new Date(Date.UTC(2026, 11, 12) + n).toISOString(),
  now,
})

const say = (
  kind: Exclude<Kind, "practice">,
  since: Minute,
  records: ReadonlyArray<ClockRecord>,
  until?: Minute
): ClockRecord =>
  checkInRecord(
    {
      kind,
      since,
      ...(until === undefined ? {} : { until }),
      note: "",
      via: "tap",
    },
    records,
    stamp(until === undefined ? since : NOW - 1)
  )

const same = (a: CheckIn, b: CheckIn): boolean => {
  const x = a.line ?? a
  const y = b.line ?? b
  return x.recordedAt === y.recordedAt && x.seq === y.seq
}

/**
 * One world's reading, minute by minute: Today's (`reviewEvidence`) and
 * the timeline's own, without Today's cut (`observed`), over one plan of
 * its facts. Each minute is read once per world, however many reports the
 * oracle asks about, so a case costs its minutes, not its minutes times its
 * reports (#3958).
 */
type Reading = {
  readonly at: (m: Minute) => Observed | null
  readonly own: (m: Minute) => Observed | null
  readonly cutoff: (report: CheckIn) => Minute | null
}
const readings = new WeakMap<World, Reading>()
function readingOf(w: World): Reading {
  const known = readings.get(w)
  if (known !== undefined) return known
  const factAt = liveFacts(w)
  const today = reviewEvidence(w, factAt)
  const once = (
    read: (m: Minute) => Observed | null
  ): ((m: Minute) => Observed | null) => {
    const seen = new Map<Minute, Observed | null>()
    return (m) => {
      if (seen.has(m)) return seen.get(m) ?? null
      const o = read(m)
      seen.set(m, o)
      return o
    }
  }
  const reading: Reading = {
    at: once(today.at),
    own: once((m) => observed(m, w, factAt)),
    cutoff: today.cutoff,
  }
  readings.set(w, reading)
  return reading
}

/**
 * The minutes Today shows `report` in `w`, up to now: from its start to its
 * own end, or a day on for one still open, which no report runs past (its
 * cap, or a fact that vouches for it).
 */
function shown(w: World, report: CheckIn): ReadonlyArray<Minute> {
  const read = readingOf(w).at
  const out: Array<Minute> = []
  const until = Math.min(w.now, report.until ?? report.from + DAY)
  for (let m = report.from; m < until; m++) {
    const o = read(m)
    if (o?.src === "said" && same(o.checkIn, report)) out.push(m)
  }
  return out
}
/** The minute after the last one `report` runs in `w`, read without Today's cut. */
function ownEnd(w: World, report: CheckIn): Minute {
  const read = readingOf(w).own
  let end = report.from
  const until = Math.min(w.now, report.until ?? report.from + DAY)
  for (let m = report.from; m < until; m++) {
    const o = read(m)
    if (o?.src === "said" && same(o.checkIn, report)) end = m + 1
  }
  return end
}

const endOf = (minutes: ReadonlyArray<Minute>, from: Minute): Minute =>
  (minutes.at(-1) ?? from - 1) + 1

type Extra =
  | { readonly k: "none" }
  | { readonly k: "same" }
  | { readonly k: "live"; readonly x: number }
  | { readonly k: "span"; readonly x: number }
  | { readonly k: "session"; readonly x: number }

const worldOf = (
  records: ReadonlyArray<ClockRecord>,
  recorded: ReadonlyArray<Recorded>,
  now: Minute = NOW,
  policy: ClockPolicy = CLOCK_POLICY
): World => ({ ...world(now, fold(records, [], recorded).happened), policy })

/** Every change kind the preview said somewhere in a grid: none passes unexercised. */
type Seen = Set<Change["k"] | "kept" | "withheld" | "later day">

/**
 * The edit that keeps `was` ending at `edited`'s old start (C2322), as the
 * sheet saves it: what "keeping the earlier end" means, not how the code
 * decides to offer it.
 */
const keepOf = (was: CheckIn, edited: CheckIn): Answer => {
  const base = {
    since: was.from,
    until: edited.from,
    note: was.note ?? "",
    via: was.via === "dial" ? ("tap" as const) : was.via,
  }
  return was.kind === "practice"
    ? { ...base, kind: "practice", practice: was.practice ?? "topik" }
    : { ...base, kind: was.kind }
}

/**
 * What is wrong with one case of the family, if anything: the preview of
 * saving `answer` over `edited` (a new span when null) against Today read
 * minute by minute before the save and after it, and the kept end, where
 * one is or could be offered, against Today after both saves.
 */
function verify(
  records: ReadonlyArray<ClockRecord>,
  recorded: ReadonlyArray<Recorded>,
  pick: ((c: CheckIn) => boolean) | null,
  answer: Answer,
  now: Minute,
  tag: string,
  seen: Seen,
  /** An older version of the edited entry the editor stayed open on (CLE1). */
  opened?: CheckIn,
  policy: ClockPolicy = CLOCK_POLICY
): ReadonlyArray<string> | null {
  const w1 = worldOf(records, recorded, now, policy)
  const edited =
    pick === null ? null : (w1.happened.checkIns.find(pick) ?? null)
  if (pick !== null && edited === null) return [`${tag}: no edited entry`]
  const given = opened ?? edited
  const outcome = outcomeOf(answer, null, w1, null, given)
  if (outcome.k !== "said") return null
  const changes = changesOf(outcome, w1, given)
  for (const c of changes) seen.add(c.k)
  const boundaries = changes.filter(
    (c): c is Extract<Change, { k: "boundary" }> => c.k === "boundary"
  )
  const saved = [...records, ...recordsOf(outcome, answer, records, stamp(now))]
  const w2 = worldOf(saved, recorded, now, policy)
  const fresh = new Set(w1.happened.checkIns.map((c) => c.line ?? c))
  const editedAfter =
    edited === null
      ? w2.happened.checkIns.find((c) => !fresh.has(c.line ?? c))
      : w2.happened.checkIns.find((c) => same(c, edited))
  const bad: Array<string> = []
  // Every report beside the edited one, open or closed, read directly: the
  // oracle shares nothing with the code's comparison, so a change it
  // misses shows here.
  const named = (c: Change): CheckIn | null =>
    c.k === "boundary" || c.k === "replaces" || c.k === "shows-again"
      ? c.was
      : null
  const minutesOf = (k: "replaces" | "shows-again", report: CheckIn): string =>
    changes
      .flatMap((c) => {
        if (c.k !== k || !same(c.was, report)) return []
        const r = c.k === "replaces" ? c.overlap : c.run
        return Array.from({ length: r.until - r.from }, (_, i) => r.from + i)
      })
      .sort((x, y) => x - y)
      .join()
  if (
    edited !== null &&
    changes.some((c) => {
      const was = named(c)
      return was !== null && same(was, edited)
    })
  )
    bad.push(`${tag}: a line names the edited entry`)
  for (const report of w1.happened.checkIns) {
    if (edited !== null && same(report, edited)) continue
    const after = w2.happened.checkIns.find((c) => same(c, report))
    if (after === undefined) {
      bad.push(`${tag}: ${report.kind} is gone from the record`)
      continue
    }
    const s1 = shown(w1, report)
    const s2 = shown(w2, after)
    if (s1.join() !== s2.join() && report.from >= answer.since + 2 * DAY)
      seen.add("later day")
    const name = `${report.kind}@${String(report.from)}${report.until === undefined ? "" : " span"}`
    const said = boundaries.filter((c) => same(c.was, report))
    if (s1.join() === s2.join()) {
      if (said.length > 0 || minutesOf("replaces", report) !== "")
        bad.push(`${tag}: ${name} unchanged, but a line names it`)
      if (minutesOf("shows-again", report) !== "")
        bad.push(`${tag}: ${name} unchanged, but shows again`)
      continue
    }
    // A span said anew replaces what it says over outright; the rest of
    // what moves reads as an edit's does.
    const over =
      edited === null
        ? s1.filter((m) => m >= outcome.save.from && m < outcome.save.until)
        : []
    const r1 = s1.filter((m) => !over.includes(m))
    const was = endOf(r1, report.from)
    const end = endOf(s2, report.from)
    let limit = Number.POSITIVE_INFINITY
    if (r1.join() === s2.join()) {
      if (said.length > 0) bad.push(`${tag}: boundary for ${name}, said over`)
    } else if (s2.length === 0) {
      // Said over in full: replaced, run by run, never a boundary.
      if (said.length > 0) bad.push(`${tag}: boundary for ${name}, said over`)
    } else if (r1.length > 0 && was !== end) {
      // Today shows it ending somewhere else: one boundary.
      limit = Math.min(was, end)
      const line = said.at(0)
      if (said.length !== 1 || line === undefined)
        bad.push(
          `${tag}: ${name} Today ${String(was)}->${String(end)}, ${String(said.length)} boundaries`
        )
      else {
        if (line.at !== end)
          bad.push(
            `${tag}: ${name} at ${String(line.at)}, Today ${String(end)}`
          )
        if (line.meets !== (end === editedAfter?.from))
          bad.push(`${tag}: ${name} meets ${String(line.meets)}`)
        // What ends it there, read from Today: its cut at its expected end
        // (and whether its own run, read without the cut, got longer); no
        // cut, where Today showed it ending at its cut before and now shows
        // it past there; or its own end.
        const cut = readingOf(w2).cutoff(after)
        const cutBefore = readingOf(w1).cutoff(report)
        const shows: Shows =
          cut === end
            ? { k: "cut", runsOn: ownEnd(w2, after) > ownEnd(w1, report) }
            : cutBefore !== null && cutBefore === was && end > cutBefore
              ? { k: "uncut", from: cutBefore }
              : { k: "end" }
        if (JSON.stringify(line.shows) !== JSON.stringify(shows))
          bad.push(
            `${tag}: ${name} shows ${JSON.stringify(line.shows)}, Today ${JSON.stringify(shows)}`
          )
      }
    } else if (said.length > 0)
      bad.push(`${tag}: boundary for ${name}, its end unchanged`)
    // Past the nearer end the boundary says it; before it, every minute
    // lost is replaced and every minute gained shows again.
    const lost = [...over, ...r1.filter((m) => m < limit && !s2.includes(m))]
      .sort((x, y) => x - y)
      .join()
    const gained = s2.filter((m) => m < limit && !r1.includes(m)).join()
    if (minutesOf("replaces", report) !== lost)
      bad.push(
        `${tag}: ${name} loses ${lost}, replaces ${minutesOf("replaces", report)}`
      )
    if (minutesOf("shows-again", report) !== gained)
      bad.push(
        `${tag}: ${name} gains ${gained}, shows again ${minutesOf("shows-again", report)}`
      )
  }
  if (edited === null) return bad
  for (const boundary of boundaries) {
    const offered = keptEndOf(boundary, given, w1, outcome)
    const prev = boundary.was
    const s1 = shown(w1, prev)
    // Keeping it applies only to a start moved later, past where Today
    // showed the report before it ending.
    const applies =
      outcome.save.from > edited.from && endOf(s1, prev.from) === edited.from
    if (!applies) {
      if (offered !== null) bad.push(`${tag}: kept end offered, not applicable`)
      continue
    }
    const keep = keepOf(prev, edited)
    const out2 = outcomeOf(keep, null, w2, null, prev)
    const w3 = worldOf(
      [...saved, ...recordsOf(out2, keep, saved, stamp(now))],
      recorded,
      now,
      policy
    )
    const prev2 = w2.happened.checkIns.find((c) => same(c, prev)) ?? prev
    const prev3 = w3.happened.checkIns.find((c) => same(c, prev))
    // Why keeping it would break the promise, read only through Today.
    const why: Array<string> = []
    if (prev3 === undefined) why.push("kept report gone")
    else if (shown(w3, prev3).join() !== s1.join())
      why.push("shows the report differently")
    // Nothing else moves with the second save (#3946).
    for (const other of w2.happened.checkIns) {
      if (same(other, prev)) continue
      const other3 = w3.happened.checkIns.find((c) => same(c, other))
      if (
        other3 === undefined ||
        shown(w2, other).join() !== shown(w3, other3).join()
      )
        why.push(`moves ${other.kind}@${String(other.from)} too`)
    }
    // The kept report loses only minutes between its old end and the new start.
    if (
      shown(w2, prev2).some(
        (m) => !s1.includes(m) && (m < edited.from || m >= outcome.save.from)
      )
    )
      why.push("unsays minutes past the new start")
    const read = readingOf(w3).at
    for (let m = edited.from; m < outcome.save.from; m++) {
      const x = read(m)
      if (x?.src === "said" || x?.src === "practice") {
        why.push(`${String(m)} is said between`)
        break
      }
    }
    if (offered !== null) {
      seen.add("kept")
      if (why.length > 0)
        bad.push(`${tag}: kept end offered, but it ${why.join("; ")}`)
    } else if (why.length === 0)
      bad.push(`${tag}: kept end withheld where it holds`)
    else seen.add("withheld")
  }
  return bad
}

/** One case of the day's grid: the report before, the edited entry and one more thing, on one morning. */
function check(
  before: Exclude<Kind, "practice">,
  edit: "live" | "span",
  old: number,
  extra: Extra,
  from: number,
  until: number | "going",
  seen: Seen
): ReadonlyArray<string> | null {
  const records: Array<ClockRecord> = []
  records.push(say(before, BASE + 40, records))
  records.push(
    say(
      "rest",
      BASE + old,
      records,
      edit === "span" ? BASE + old + 45 : undefined
    )
  )
  if (extra.k === "same") records.push(say("other", BASE + old, records))
  if (extra.k === "live") records.push(say("other", BASE + extra.x, records))
  if (extra.k === "span")
    records.push(
      say("appointment", BASE + extra.x, records, BASE + extra.x + 10)
    )
  const recorded: ReadonlyArray<Recorded> =
    extra.k === "session"
      ? [
          {
            from: BASE + extra.x,
            minutes: 10,
            practice: "topik",
            reached: "finished",
          },
        ]
      : []
  const answer: Answer =
    until === "going"
      ? {
          since: BASE + from,
          until: NOW,
          going: true,
          kind: "rest",
          note: "",
          via: "tap",
        }
      : {
          since: BASE + from,
          until: BASE + until,
          kind: "rest",
          note: "",
          via: "tap",
        }
  const tag = `${before} ${edit} old=${String(old)} ${JSON.stringify(extra)} from=${String(from)} until=${String(until)}`
  return verify(
    records,
    recorded,
    (c) => c.kind === "rest",
    answer,
    NOW,
    tag,
    seen
  )
}

/** The starts an edit moves to, each old start (60, 100) among them: an edit of its end alone, and a move of more than a day. */
const STARTS = [
  -1500, -1000, 0, 15, 30, 45, 50, 60, 70, 95, 100, 110, 130, 160, 200, 230,
  260,
] as const
/** The one more thing in the edited entry's way, in four slices: nothing or a live start the same minute as the old one, then each kind from 50, 85 and 150. */
const EXTRAS: ReadonlyArray<ReadonlyArray<Extra>> = [
  [{ k: "none" }, { k: "same" }],
  ...[50, 85, 150].map((x): ReadonlyArray<Extra> => [
    { k: "live", x },
    { k: "span", x },
    { k: "session", x },
  ]),
]

describe("RDB1 (C2320, C2322): an edit's preview is what Today shows after the save, over the family", () => {
  // What the whole grid said, and how many cases it held, across its slices.
  const said: Seen = new Set()
  let cases = 0
  // One test per report before, edited entry, its old start and slice of
  // what is in its way, under the file's budget.
  it.each(
    (["drive", "other"] as const).flatMap((before) =>
      (["live", "span"] as const).flatMap((edit) =>
        ([60, 100] as const).flatMap((old) =>
          EXTRAS.map((_, slice) => [before, edit, old, slice] as const)
        )
      )
    )
  )(
    "holds in every case, before %s, editing a %s entry from %i, slice %i",
    (before, edit, old, slice) => {
      const bad: Array<string> = []
      let mine = 0
      let saved = 0
      for (const extra of EXTRAS[slice] ?? [])
        for (const from of STARTS)
          for (const until of [from + 15, from + 60, "going" as const]) {
            mine++
            const found = check(before, edit, old, extra, from, until, said)
            if (found === null) continue
            saved++
            bad.push(...found)
          }
      cases += mine
      // Every case has an outcome to save, so each is checked: none passes
      // vacuously.
      expect(saved).toBe(mine)
      expect(bad).toEqual([])
    }
  )

  it("covers every case, says each line somewhere in the grid, and both offers and withholds a kept end", () => {
    // 2 reports before x 2 edited entries x 2 old starts x 11 things in its
    // way x 17 new starts x 3 ends.
    expect(cases).toBe(2 * 2 * 2 * 11 * STARTS.length * 3)
    for (const k of [
      "boundary",
      "replaces",
      "shows-again",
      "kept",
      "withheld",
    ] as const)
      expect(said).toContain(k)
  })
})

const MEAL: Task = "home/eat"
const DAY5 = at(SAT, 14)

/**
 * The family across days (#3946's review): a task dialled whose usual
 * length reads its runs over four weeks (`usualOf`), so an edit on an
 * earlier day moves where Today cuts a later report of the same task; an
 * edit that changes the kind or gives a note, so the task is no longer
 * kept; and a span said anew over a gap.
 */
function checkDays(
  usual: "short" | "long",
  before: "meal" | "other",
  edited: "span" | "meal" | "new",
  since: number,
  length: number,
  kind: "other" | "rest",
  note: "" | "lunch",
  seen: Seen
): ReadonlyArray<string> | null {
  const records: Array<ClockRecord> = []
  const dial = (day: number, from: number, until?: number): void => {
    records.push(
      modeRecord(
        MEAL,
        {
          from: at(day, 8) + from,
          ...(until === undefined ? {} : { until: at(day, 8) + until }),
        },
        records,
        stamp(until === undefined ? at(day, 8) + from : at(day, 23))
      )
    )
  }
  // Runs of the meal on other days: the usual length is their median.
  dial(SAT - 4, 0, usual === "long" ? 150 : 30)
  dial(SAT - 2, 0, 30)
  // The edited morning, three days before.
  const day = SAT - 3
  if (before === "meal") dial(day, 0)
  else records.push(say("other", at(day, 8), records))
  records.push(say("appointment", at(day, 8, 30), records, at(day, 9)))
  records.push(say("leisure", at(day, 9), records))
  // Today: the meal again, cut at its usual length, then leisure.
  dial(SAT, 0)
  records.push(say("leisure", at(SAT, 10), records))
  const base = {
    since: at(day, 8) + since,
    until: at(day, 8) + since + length,
    note,
    via: "tap" as const,
  }
  const answer: Answer = { ...base, kind }
  const pick =
    edited === "new"
      ? null
      : edited === "span"
        ? (c: CheckIn): boolean => c.kind === "appointment"
        : (c: CheckIn): boolean => c.mode === MEAL && c.from === at(day, 8)
  const tag = `usual=${usual} before=${before} edit=${edited} since=${String(since)} len=${String(length)} ${kind} "${note}"`
  return verify(records, [], pick, answer, DAY5, tag, seen)
}

describe("RDB1 across days: an edit moves a later report of the same task, and the preview says so", () => {
  // What the whole grid said, and how many cases it held, across its slices.
  const said: Seen = new Set()
  let cases = 0
  const checked = { short: 0, long: 0 }

  // One test per usual length, report before and edit, under the file's
  // budget: the meal itself is edited only where it is the report before.
  it.each(
    (["short", "long"] as const).flatMap((usual) =>
      (["meal", "other"] as const).flatMap((before) =>
        (["span", "meal", "new"] as const)
          .filter((edited) => edited !== "meal" || before === "meal")
          .map((edited) => [usual, before, edited] as const)
      )
    )
  )(
    "holds in every case, usual %s, before %s, editing %s",
    (usual, before, edited) => {
      const bad: Array<string> = []
      for (const since of [-10, 15, 45])
        for (const length of [15, 150])
          for (const kind of ["other", "rest"] as const)
            for (const note of ["", "lunch"] as const) {
              cases++
              const found = checkDays(
                usual,
                before,
                edited,
                since,
                length,
                kind,
                note,
                said
              )
              if (found === null) continue
              checked[usual]++
              bad.push(...found)
            }
      expect(bad).toEqual([])
    }
  )

  it("covers every case, moves a later day's meal, and says each line and a kept end", () => {
    // 2 usual lengths x 5 edits (3 of a meal before, 2 of something else)
    // x 3 starts x 2 lengths x 2 kinds x 2 notes.
    expect(cases).toBe(2 * 5 * 3 * 2 * 2 * 2)
    expect(checked.short).toBeGreaterThan(80)
    expect(checked.long).toBeGreaterThan(80)
    for (const k of [
      "boundary",
      "replaces",
      "later day",
      "kept",
      "withheld",
    ] as const)
      expect(said).toContain(k)
  })
})

/** A meal dialled on `day` from `h:mm`, to `until` minutes later if given. */
function meal(
  records: Array<ClockRecord>,
  day: number,
  h: number,
  mm: number,
  minutes?: number
): void {
  const from = at(day, h, mm)
  records.push(
    modeRecord(
      MEAL,
      { from, ...(minutes === undefined ? {} : { until: from + minutes }) },
      records,
      stamp(minutes === undefined ? from : at(day, 23))
    )
  )
}

describe("RDB1 at the edge of the edit's own reading (#3946's second review)", () => {
  it("says Today now cuts a meal whose own run didn't change (C2344)", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 240)
    meal(records, 3, 5, 0, 150)
    meal(records, 4, 7, 0)
    records.push(say("leisure", at(4, 9), records))
    const w = worldOf(records, [], at(5, 12))
    const edited = w.happened.checkIns.find(
      (c) => c.mode === MEAL && c.from === at(3, 5)
    )
    if (edited === undefined) throw new Error("the meal")
    const answer: Answer = {
      since: at(3, 5),
      until: at(3, 5, 30),
      kind: "other",
      note: "",
      via: "tap",
    }
    // The usual length goes from 150 to 30 minutes: Today showed the 4th's
    // meal to 9:00, and now cuts it at 7:30. Its own run is the same.
    const changes = changesOf(
      outcomeOf(answer, null, w, null, edited),
      w,
      edited
    )
    expect(changes).toMatchObject([
      { k: "boundary", at: at(4, 7, 30), shows: { k: "cut", runsOn: false } },
    ])
    const said = changes.map((c) =>
      CLOCK_WORDS.correct.change(c, (m) => String(m), SEED_TREE)
    )
    expect(said[0]).toMatch(
      /^Today now shows .+ only to \d+, its expected end\. No new entry\.$/
    )
    const seen: Seen = new Set()
    const pick = (c: CheckIn): boolean => c.mode === MEAL && c.from === at(3, 5)
    expect(
      verify(records, [], pick, answer, at(5, 12), "cut, not run on", seen)
    ).toEqual([])
  })

  it("doesn't say a report runs on where a span hides its tail (C2344)", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 30)
    meal(records, 3, 5, 0, 30)
    meal(records, 4, 7, 0)
    records.push(say("appointment", at(4, 7, 40), records, at(4, 9, 30)))
    records.push(say("leisure", at(4, 7, 50), records))
    const w = worldOf(records, [], at(5, 12))
    const leisure = w.happened.checkIns.find((c) => c.kind === "leisure")
    if (leisure === undefined) throw new Error("leisure")
    const answer: Answer = {
      since: at(4, 9),
      until: at(4, 10),
      kind: "leisure",
      note: "",
      via: "tap",
    }
    // Its record runs on to 9:00 now, but the span hides all of that: Today
    // showed it to 7:40 and now cuts it at 7:30.
    const changes = changesOf(
      outcomeOf(answer, null, w, null, leisure),
      w,
      leisure
    )
    expect(changes).toContainEqual(
      expect.objectContaining({
        k: "boundary",
        at: at(4, 7, 30),
        shows: { k: "cut", runsOn: false },
      })
    )
    const seen: Seen = new Set()
    const pick = (c: CheckIn): boolean => c.kind === "leisure"
    expect(
      verify(records, [], pick, answer, at(5, 12), "hidden tail", seen)
    ).toEqual([])
  })

  it("names the old cut where the save moves the expected end too (C2344)", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 240)
    meal(records, 3, 5, 0, 30)
    meal(records, 4, 7, 0)
    records.push(say("leisure", at(4, 9), records))
    const w = worldOf(records, [], at(5, 12))
    const edited = w.happened.checkIns.find(
      (c) => c.mode === MEAL && c.from === at(3, 5)
    )
    if (edited === undefined) throw new Error("the meal")
    const answer: Answer = {
      since: at(3, 5),
      until: at(3, 7, 30),
      kind: "other",
      note: "",
      via: "tap",
    }
    // The usual length goes from 30 to 150 minutes: Today showed the 4th's
    // meal to 7:30, and now to 9:00, where leisure starts, before 9:30.
    const changes = changesOf(
      outcomeOf(answer, null, w, null, edited),
      w,
      edited
    )
    expect(changes).toMatchObject([
      {
        k: "boundary",
        at: at(4, 9),
        shows: { k: "uncut", from: at(4, 7, 30) },
      },
    ])
    const seen: Seen = new Set()
    const pick = (c: CheckIn): boolean => c.mode === MEAL && c.from === at(3, 5)
    expect(
      verify(records, [], pick, answer, at(5, 12), "moved expectation", seen)
    ).toEqual([])
  })

  it("names a meal starting just before a day past the edit, whose cut the edit moves past it", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 150)
    meal(records, 3, 5, 0, 30)
    meal(records, 4, 7, 0)
    records.push(say("leisure", at(4, 10, 45), records))
    const answer: Answer = {
      since: at(3, 5),
      until: at(3, 7, 30),
      kind: "other",
      note: "",
      via: "tap",
    }
    const seen: Seen = new Set()
    const edited = (c: CheckIn): boolean =>
      c.mode === MEAL && c.from === at(3, 5)
    expect(
      verify(records, [], edited, answer, at(5, 12), "edge", seen)
    ).toEqual([])
    expect(seen).toContain("boundary")
  })

  it("withholds a kept end that would move that meal", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 60)
    meal(records, 3, 5, 0)
    records.push(say("other", at(3, 5, 30), records))
    records.push(say("leisure", at(3, 8), records))
    meal(records, 4, 7, 30)
    records.push(say("leisure", at(4, 11), records))
    const answer: Answer = {
      since: at(3, 6, 30),
      until: at(3, 8),
      kind: "other",
      note: "",
      via: "tap",
    }
    const seen: Seen = new Set()
    const edited = (c: CheckIn): boolean =>
      c.kind === "other" && c.mode === undefined && c.from === at(3, 5, 30)
    expect(
      verify(records, [], edited, answer, at(5, 12), "edge kept", seen)
    ).toEqual([])
  })
})

describe("RDB1 with the editor open on an older version (CLE1)", () => {
  it("previews the task the save keeps, by the version the editor opened on", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 150)
    meal(records, 3, 5, 0, 30)
    const opened = worldOf(records, [], at(5, 12)).happened.checkIns.at(-1)
    if (opened === undefined) throw new Error("the meal")
    // Since corrected to a check-in with a note: no longer the task dialled.
    records.push(
      checkInRecord(
        {
          kind: "other",
          since: at(3, 5),
          until: at(3, 5, 30),
          note: "lunch",
          via: "tap",
        },
        records,
        stamp(at(3, 23)),
        { recordedAt: opened.recordedAt, seq: opened.seq }
      )
    )
    meal(records, 4, 7, 0)
    records.push(say("leisure", at(4, 10, 45), records))
    const answer: Answer = {
      since: at(3, 5),
      until: at(3, 7, 30),
      kind: "other",
      note: "",
      via: "tap",
    }
    const seen: Seen = new Set()
    const edited = (c: CheckIn): boolean =>
      c.from === at(3, 5) && c.until !== undefined
    expect(
      verify(
        records,
        [],
        edited,
        answer,
        at(5, 12),
        "opened older",
        seen,
        opened
      )
    ).toEqual([])
    // The save keeps the meal dialled, so day 4's meal is cut later.
    expect(seen).toContain("boundary")
  })
})

describe("C2322 with the editor open on an older version (CLE1)", () => {
  it("offers or withholds the kept end exactly where it holds", () => {
    const records: Array<ClockRecord> = []
    meal(records, 1, 5, 0, 30)
    meal(records, 2, 5, 0, 150)
    records.push(say("other", at(3, 5), records))
    meal(records, 3, 5, 30)
    const opened = worldOf(records, [], at(5, 12)).happened.checkIns.at(-1)
    if (opened === undefined) throw new Error("the meal")
    // Since corrected, still going, to something else with a note.
    records.push(
      checkInRecord(
        { kind: "other", since: at(3, 5, 30), note: "lunch", via: "tap" },
        records,
        stamp(at(3, 6)),
        { recordedAt: opened.recordedAt, seq: opened.seq }
      )
    )
    records.push(say("leisure", at(3, 9), records))
    meal(records, 4, 7, 0)
    records.push(say("leisure", at(4, 10, 45), records))
    const seen: Seen = new Set()
    const edited = (c: CheckIn): boolean => c.from === at(3, 5, 30)
    for (const since of [at(3, 6), at(3, 6, 30)]) {
      const answer: Answer = {
        since,
        until: since + 60,
        kind: "other",
        note: "",
        via: "tap",
      }
      expect(
        verify(
          records,
          [],
          edited,
          answer,
          at(5, 12),
          "opened kept",
          seen,
          opened
        )
      ).toEqual([])
    }
    expect(seen.has("kept") || seen.has("withheld")).toBe(true)
  })
})

describe("RDB1 when an edit changes the kind of a day a case reads", () => {
  it("names a later report whose usual length the day's late-night mark moves", () => {
    // TOPIK runs 30 minutes, except on late nights: an edit of the sleep that
    // made day 12 one changes which sittings count.
    const policy: ClockPolicy = {
      ...CLOCK_POLICY,
      cases: [
        {
          task: "home/study/topik",
          context: "late-night",
          as: "expectation",
          minutes: 30,
        },
      ],
    }
    const recorded: Array<Recorded> = [
      ...[9, 10, 11].map((d) => ({
        from: at(d, 18),
        minutes: 30,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
      ...[8, 11, 14, 17].map((h) => ({
        from: at(12, h),
        minutes: 120,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
    ]
    const records: Array<ClockRecord> = []
    records.push(say("sleep", at(12, 1), records, at(12, 5)))
    records.push(
      modeRecord(
        "home/study/topik",
        { from: at(14, 10) },
        records,
        stamp(at(14, 10))
      )
    )
    records.push(say("other", at(14, 12, 30), records))
    const answer: Answer = {
      since: at(12, 1),
      until: at(12, 5),
      kind: "other",
      note: "",
      via: "tap",
    }
    const seen: Seen = new Set()
    const edited = (c: CheckIn): boolean => c.kind === "sleep"
    expect(
      verify(
        records,
        recorded,
        edited,
        answer,
        at(15, 12),
        "late night",
        seen,
        undefined,
        policy
      )
    ).toEqual([])
    expect(seen).toContain("boundary")
  })

  it("names it for a sleep said anew too, before the report or on its own day", () => {
    const policy: ClockPolicy = {
      ...CLOCK_POLICY,
      cases: [
        {
          task: "home/study/topik",
          context: "late-night",
          as: "expectation",
          minutes: 30,
        },
      ],
    }
    const recorded: Array<Recorded> = [
      ...[9, 10, 11].map((d) => ({
        from: at(d, 18),
        minutes: 30,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
      ...[8, 11, 14, 17].map((h) => ({
        from: at(12, h),
        minutes: 120,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
    ]
    const records: Array<ClockRecord> = []
    records.push(
      modeRecord(
        "home/study/topik",
        { from: at(14, 10) },
        records,
        stamp(at(14, 10))
      )
    )
    records.push(say("other", at(14, 12, 30), records))
    for (const day of [12, 14]) {
      const answer: Answer = {
        since: at(day, 1),
        until: at(day, 5),
        kind: "sleep",
        note: "",
        via: "tap",
      }
      const seen: Seen = new Set()
      expect(
        verify(
          records,
          recorded,
          null,
          answer,
          at(15, 12),
          `new sleep on ${String(day)}`,
          seen,
          undefined,
          policy
        )
      ).toEqual([])
      expect(seen).toContain("boundary")
    }
  })

  it("leaves a gap review that moves only a cut unheld, and says where Today now shows it (C2343)", () => {
    const policy: ClockPolicy = {
      ...CLOCK_POLICY,
      cases: [
        {
          task: "home/study/topik",
          context: "late-night",
          as: "expectation",
          minutes: 30,
        },
      ],
    }
    const recorded: Array<Recorded> = [9, 10, 11, 12].map((d) => ({
      from: at(d, 18),
      minutes: 120,
      practice: "topik" as const,
      reached: "finished" as const,
    }))
    const records: Array<ClockRecord> = []
    records.push(
      modeRecord(
        "home/study/topik",
        { from: at(14, 10) },
        records,
        stamp(at(14, 10))
      )
    )
    records.push(say("other", at(14, 12, 30), records))
    const w = worldOf(records, recorded, at(15, 12), policy)
    // A sleep over the small hours makes the 14th a late night: TOPIK's
    // expectation there is the case's 30 minutes.
    const answer: Answer = {
      since: at(14, 0),
      until: at(14, 6),
      kind: "sleep",
      note: "",
      via: "tap",
    }
    const changes = changesOf(outcomeOf(answer, null, w, null, null), w, null)
    expect(changes).toMatchObject([
      {
        k: "boundary",
        at: at(14, 10, 30),
        shows: { k: "cut", runsOn: false },
      },
    ])
    // Nothing said or recorded is said over: the review is not held.
    expect(leavesGap(changes)).toBe(false)
    // That night said as something else instead, the cut lifts.
    const slept = [...records, say("sleep", at(14, 0), records, at(14, 6))]
    const w2 = worldOf(slept, recorded, at(15, 12), policy)
    const sleep = w2.happened.checkIns.find((c) => c.kind === "sleep")
    if (sleep === undefined) throw new Error("the sleep")
    const lifted = changesOf(
      outcomeOf({ ...answer, kind: "other" }, null, w2, null, sleep),
      w2,
      sleep
    )
    expect(
      lifted.map((c) =>
        CLOCK_WORDS.correct.change(c, (m) => String(m), SEED_TREE)
      )
    ).toContain(
      `Today now shows TOPIK to ${String(at(14, 12, 30))}, no longer only to ${String(at(14, 10, 30))}. No new entry.`
    )
  })
})

describe("C2322 over the kept report's whole span (#3955, Codex)", () => {
  it("withholds a kept end whose second save would say over a span said inside the report, a day back", () => {
    // Something else said afterwards from yesterday 18:00 to today 23:00;
    // Leisure said over yesterday 19:00-20:00; Rest over today 22:00-23:00.
    // Each said last night, before now, so the second save is newer.
    const records: Array<ClockRecord> = []
    const said = (
      kind: Exclude<Kind, "practice">,
      since: Minute,
      until: Minute
    ): void => {
      records.push(
        checkInRecord(
          { kind, since, until, note: "", via: "tap" },
          records,
          stamp(at(2, 23, 30))
        )
      )
    }
    said("other", at(1, 18), at(2, 23))
    said("leisure", at(1, 19), at(1, 20))
    said("rest", at(2, 22), at(2, 23))
    const answer: Answer = {
      since: at(2, 22, 30),
      until: at(2, 23),
      kind: "rest",
      note: "",
      via: "tap",
    }
    const seen: Seen = new Set()
    const pick = (c: CheckIn): boolean => c.kind === "rest"
    // Kept ending at 22:00, Something else is said anew over its whole
    // span, newer than Leisure, so yesterday's Leisure would be said over.
    expect(
      verify(records, [], pick, answer, at(3, 12), "whole span", seen)
    ).toEqual([])
    expect(seen).toContain("withheld")
    expect(seen).not.toContain("kept")
  })
})
