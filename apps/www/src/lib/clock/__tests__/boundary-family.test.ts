/**
 * C2320 and C2322, over their family: an edit of a report's start, beside
 * the report before it, previews exactly what Today shows after the save.
 * Each case goes through the real pipeline, as the sheet saves it: records,
 * `fold`, `changesOf`, `recordsOf`, `fold` again, then Today's reading
 * (`reviewEvidence`) minute by minute.
 *
 * The family's dimensions: the report before (a drive, with its expected
 * end, or something else); the edited report's old start; one more thing
 * in its way (nothing, another live start, a span said afterwards, a
 * session the app recorded, each before, at or after the old start); the
 * edit's new start (before, at, inside and after the old run, past the
 * grace); and its end (ended, or still going). The oracle reads the report
 * before directly, not through the code's own gate for it.
 * Bounded to run in seconds.
 */
import { describe, expect, it } from "vitest"

import type { Answer, Change } from "@/lib/clock/correct"
import { changesOf, keptEndOf, outcomeOf, recordsOf } from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { checkInRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { World } from "@/lib/clock/observed"
import type { ClockRecord } from "@/lib/clock/record"
import { reviewEvidence } from "@/lib/clock/reporting"
import type { CheckIn, Kind, Minute, Recorded } from "@/lib/clock/types"

import { at, world } from "./world"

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

/** The minutes Today shows `report` in `w`. */
function shown(w: World, report: CheckIn): ReadonlyArray<Minute> {
  const read = reviewEvidence(w).at
  const out: Array<Minute> = []
  for (let m = report.from; m < w.now; m++) {
    const o = read(m)
    if (o?.src === "said" && same(o.checkIn, report)) out.push(m)
  }
  return out
}
const endOf = (minutes: ReadonlyArray<Minute>, from: Minute): Minute =>
  (minutes.at(-1) ?? from - 1) + 1

type Extra =
  | { readonly k: "none" }
  | { readonly k: "live"; readonly x: number }
  | { readonly k: "span"; readonly x: number }
  | { readonly k: "session"; readonly x: number }

const worldOf = (
  records: ReadonlyArray<ClockRecord>,
  recorded: ReadonlyArray<Recorded>
): World => world(NOW, fold(records, [], recorded).happened)

/** What is wrong with the preview of one case, if anything. */
function check(
  before: Exclude<Kind, "practice">,
  old: number,
  extra: Extra,
  from: number,
  until: number | "going"
): ReadonlyArray<string> | null {
  const records: Array<ClockRecord> = []
  records.push(say(before, BASE + 40, records))
  records.push(say("rest", BASE + old, records))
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
  const w1 = worldOf(records, recorded)
  const edited = w1.happened.checkIns.find((c) => c.kind === "rest")
  if (edited === undefined) return ["no edited report"]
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
  const outcome = outcomeOf(answer, null, w1, null, edited)
  if (outcome.k !== "said") return null
  const changes = changesOf(outcome, w1, edited)
  const boundaries = changes.filter(
    (c): c is Extract<Change, { k: "boundary" }> => c.k === "boundary"
  )
  const saved = [...records, ...recordsOf(outcome, answer, records, stamp(NOW))]
  const w2 = worldOf(saved, recorded)
  const editedAfter = w2.happened.checkIns.find((c) => same(c, edited))
  const tag = `${before} old=${String(old)} ${JSON.stringify(extra)} from=${String(from)} until=${String(until)}`
  const bad: Array<string> = []
  // Every report going on beside the edited one, read directly: the oracle
  // shares no gate with the code, so a change it misses shows here.
  for (const report of w1.happened.checkIns) {
    if (report.until !== undefined || same(report, edited)) continue
    const after = w2.happened.checkIns.find((c) => same(c, report))
    if (after === undefined) {
      bad.push(`${tag}: ${report.kind} is gone from the record`)
      continue
    }
    const s1 = shown(w1, report)
    const s2 = shown(w2, after)
    const was = endOf(s1, report.from)
    const now = endOf(s2, report.from)
    const line = boundaries.find((c) => same(c.was, report))
    if (s2.length === 0) {
      // Said over in full: a replacement, never a boundary.
      if (line !== undefined)
        bad.push(`${tag}: boundary for ${report.kind}, said over`)
      if (
        s1.length > 0 &&
        !changes.some((c) => c.k === "replaces" && same(c.was, report))
      )
        bad.push(`${tag}: ${report.kind} said over with no replaces line`)
    } else if (was !== now) {
      if (line === undefined)
        bad.push(
          `${tag}: ${report.kind} Today ${String(was)}->${String(now)}, no boundary`
        )
      else {
        if (line.at !== now)
          bad.push(
            `${tag}: ${report.kind} at ${String(line.at)}, Today ${String(now)}`
          )
        if (line.meets !== (now === editedAfter?.from))
          bad.push(`${tag}: ${report.kind} meets ${String(line.meets)}`)
        const cut = reviewEvidence(w2).cutoff(after)
        if ((line.cut !== null) !== (cut === now))
          bad.push(`${tag}: ${report.kind} cut ${String(line.cut)}`)
      }
    } else if (line !== undefined)
      bad.push(`${tag}: boundary for ${report.kind}, Today unchanged`)
  }
  for (const boundary of boundaries) {
    // Keeping its earlier end: after both saves, Today shows it as before
    // up to the old start, and nothing said from there to the new start.
    const keep = keptEndOf(boundary, edited, w1, outcome)
    if (keep === null) continue
    const prev = boundary.was
    const out2 = outcomeOf(keep, null, w2, null, prev)
    const w3 = worldOf(
      [...saved, ...recordsOf(out2, keep, saved, stamp(NOW))],
      recorded
    )
    const prev3 = w3.happened.checkIns.find((c) => same(c, prev))
    if (prev3 === undefined) {
      bad.push(`${tag}: kept report gone`)
      continue
    }
    const s1 = shown(w1, prev)
    if (shown(w3, prev3).join() !== s1.filter((m) => m < edited.from).join())
      bad.push(`${tag}: kept end shows the report differently`)
    const read = reviewEvidence(w3).at
    for (let m = edited.from; m < outcome.save.from; m++) {
      const x = read(m)
      if (x?.src === "said" || x?.src === "practice") {
        bad.push(
          `${tag}: kept end says nothing from ${String(edited.from)}, but ${String(m)} is said`
        )
        break
      }
    }
  }
  return bad
}

describe("C2320, C2322: the boundary preview is what Today shows after the save, over the family", () => {
  it("holds in every case", () => {
    // Including each old start (60, 100): an edit of its end alone.
    const starts = [
      0, 15, 30, 45, 50, 60, 70, 95, 100, 110, 130, 160, 200, 230, 260,
    ]
    const extras: ReadonlyArray<Extra> = [
      { k: "none" },
      ...[50, 85, 150].flatMap((x): ReadonlyArray<Extra> => [
        { k: "live", x },
        { k: "span", x },
        { k: "session", x },
      ]),
    ]
    const bad: Array<string> = []
    let cases = 0
    let checked = 0
    for (const before of ["drive", "other"] as const)
      for (const old of [60, 100])
        for (const extra of extras)
          for (const from of starts)
            for (const until of [from + 15, from + 60, "going" as const]) {
              cases++
              const found = check(before, old, extra, from, until)
              if (found === null) continue
              checked++
              bad.push(...found)
            }
    expect(cases).toBeGreaterThan(1500)
    // Every case with an outcome to save is checked: none passes vacuously.
    expect(checked).toBeGreaterThan(cases * 0.9)
    expect(bad).toEqual([])
  })
})
