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
 * through the code's own comparison. Bounded to run in seconds.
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
  | { readonly k: "same" }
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
  edit: "live" | "span",
  old: number,
  extra: Extra,
  from: number,
  until: number | "going"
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
  const tag = `${before} ${edit} old=${String(old)} ${JSON.stringify(extra)} from=${String(from)} until=${String(until)}`
  const bad: Array<string> = []
  // Every report beside the edited one, open or closed, read directly: the
  // oracle shares nothing with the code's comparison, so a change it
  // misses shows here.
  const lines = (report: CheckIn, k: Change["k"]): ReadonlyArray<Change> =>
    changes.filter(
      (c) =>
        c.k === k &&
        (c.k === "boundary" || c.k === "replaces" || c.k === "shows-again") &&
        same(c.was, report)
    )
  const minutesOf = (k: "replaces" | "shows-again", report: CheckIn): string =>
    lines(report, k)
      .flatMap((c) => {
        const r =
          c.k === "replaces" ? c.overlap : c.k === "shows-again" ? c.run : null
        if (r === null) return []
        return Array.from({ length: r.until - r.from }, (_, i) => r.from + i)
      })
      .sort((x, y) => x - y)
      .join()
  if (
    changes.some(
      (c) =>
        (c.k === "boundary" || c.k === "replaces" || c.k === "shows-again") &&
        same(c.was, edited)
    )
  )
    bad.push(`${tag}: a line names the edited entry`)
  for (const report of w1.happened.checkIns) {
    if (same(report, edited)) continue
    const after = w2.happened.checkIns.find((c) => same(c, report))
    if (after === undefined) {
      bad.push(`${tag}: ${report.kind} is gone from the record`)
      continue
    }
    const s1 = shown(w1, report)
    const s2 = shown(w2, after)
    const name = `${report.kind}${report.until === undefined ? "" : " span"}`
    const said = boundaries.filter((c) => same(c.was, report))
    if (s1.join() === s2.join()) {
      if (said.length > 0 || minutesOf("replaces", report) !== "")
        bad.push(`${tag}: ${name} unchanged, but a line names it`)
      if (minutesOf("shows-again", report) !== "")
        bad.push(`${tag}: ${name} unchanged, but shows again`)
      continue
    }
    const was = endOf(s1, report.from)
    const now = endOf(s2, report.from)
    let limit = Number.POSITIVE_INFINITY
    if (s2.length === 0) {
      // Said over in full: replaced, run by run, never a boundary.
      if (said.length > 0) bad.push(`${tag}: boundary for ${name}, said over`)
    } else if (s1.length > 0 && was !== now) {
      limit = Math.min(was, now)
      const line = said.at(0)
      if (said.length !== 1 || line === undefined)
        bad.push(
          `${tag}: ${name} Today ${String(was)}->${String(now)}, ${String(said.length)} boundaries`
        )
      else {
        if (line.at !== now)
          bad.push(
            `${tag}: ${name} at ${String(line.at)}, Today ${String(now)}`
          )
        if (line.meets !== (now === editedAfter?.from))
          bad.push(`${tag}: ${name} meets ${String(line.meets)}`)
        const cut = reviewEvidence(w2).cutoff(after)
        if ((line.cut !== null) !== (cut === now))
          bad.push(`${tag}: ${name} cut ${String(line.cut)}`)
      }
    } else if (said.length > 0)
      bad.push(`${tag}: boundary for ${name}, its end unchanged`)
    // Past the nearer end the boundary says it; before it, every minute
    // lost is replaced and every minute gained shows again.
    const lost = s1.filter((m) => m < limit && !s2.includes(m)).join()
    const gained = s2.filter((m) => m < limit && !s1.includes(m)).join()
    if (minutesOf("replaces", report) !== lost)
      bad.push(
        `${tag}: ${name} loses ${lost}, replaces ${minutesOf("replaces", report)}`
      )
    if (minutesOf("shows-again", report) !== gained)
      bad.push(
        `${tag}: ${name} gains ${gained}, shows again ${minutesOf("shows-again", report)}`
      )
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
    if (shown(w3, prev3).join() !== s1.join())
      bad.push(`${tag}: kept end shows the report differently`)
    // Nothing else moves with the second save (#3946).
    for (const other of w2.happened.checkIns) {
      if (same(other, prev)) continue
      const other3 = w3.happened.checkIns.find((c) => same(c, other))
      if (
        other3 === undefined ||
        shown(w2, other).join() !== shown(w3, other3).join()
      )
        bad.push(`${tag}: kept end moves ${other.kind} too`)
    }
    // The kept report loses only minutes between its old end and the new start.
    const s2 = shown(
      w2,
      w2.happened.checkIns.find((c) => same(c, prev)) ?? prev
    )
    if (
      s2.some(
        (m) => !s1.includes(m) && (m < edited.from || m >= outcome.save.from)
      )
    )
      bad.push(`${tag}: kept end unsays minutes past the new start`)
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

describe("RDB1 (C2320, C2322): an edit's preview is what Today shows after the save, over the family", () => {
  // One test per report before and edited entry, so each slice runs in
  // about a second.
  it.each([
    ["drive", "live"],
    ["drive", "span"],
    ["other", "live"],
    ["other", "span"],
  ] as const)(
    "holds in every case, before %s, editing a %s entry",
    (before, edit) => {
      const starts = [
        -1500, -1000, 0, 15, 30, 45, 50, 60, 70, 95, 100, 110, 130, 160, 200,
        230, 260,
      ]
      const extras: ReadonlyArray<Extra> = [
        { k: "none" },
        { k: "same" },
        ...[50, 85, 150].flatMap((x): ReadonlyArray<Extra> => [
          { k: "live", x },
          { k: "span", x },
          { k: "session", x },
        ]),
      ]
      const bad: Array<string> = []
      let cases = 0
      let checked = 0
      for (const old of [60, 100])
        for (const extra of extras)
          for (const from of starts)
            for (const until of [from + 15, from + 60, "going" as const]) {
              cases++
              const found = check(before, edit, old, extra, from, until)
              if (found === null) continue
              checked++
              bad.push(...found)
            }
      expect(cases).toBeGreaterThan(1100)
      // Every case with an outcome to save is checked: none passes vacuously.
      expect(checked).toBeGreaterThan(cases * 0.9)
      expect(bad).toEqual([])
    }
  )
})
