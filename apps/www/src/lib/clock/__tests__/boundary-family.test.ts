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
 * session the app recorded); the edit's new start (before, inside and
 * after the old run, past the grace); and its end (ended, or still going).
 * Bounded to run in seconds.
 */
import { describe, expect, it } from "vitest"

import type { Answer, Change } from "@/lib/clock/correct"
import { changesOf, keptEndOf, outcomeOf, recordsOf } from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { checkInRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { World } from "@/lib/clock/observed"
import { checkInEnd, observed } from "@/lib/clock/observed"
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
  // Linked cases only (below): null for one that isn't.
  // Only a report linked to the edited one: one that ran up to its start.
  const o = observed(edited.from - 1, w1)
  if (
    o?.src !== "said" ||
    o.checkIn.until !== undefined ||
    checkInEnd(o.checkIn, w1) !== edited.from
  )
    return null
  const prev = o.checkIn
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
  const boundary = changes.find(
    (c): c is Extract<Change, { k: "boundary" }> => c.k === "boundary"
  )
  const saved = [...records, ...recordsOf(outcome, answer, records, stamp(NOW))]
  const w2 = worldOf(saved, recorded)
  const prev2 = w2.happened.checkIns.find((c) => same(c, prev))
  if (prev2 === undefined) return ["the report before is gone from the record"]
  const s1 = shown(w1, prev)
  const s2 = shown(w2, prev2)
  const was = endOf(s1, prev.from)
  const now = endOf(s2, prev.from)
  const tag = `${before} old=${String(old)} ${JSON.stringify(extra)} from=${String(from)} until=${String(until)}`
  const bad: Array<string> = []
  if (s2.length === 0) {
    // Said over in full: a replacement, never a boundary.
    if (boundary !== undefined)
      bad.push(`${tag}: boundary for a report said over`)
    if (
      s1.length > 0 &&
      !changes.some((c) => c.k === "replaces" && same(c.was, prev))
    )
      bad.push(`${tag}: report said over with no replaces line`)
  } else if (was !== now) {
    if (boundary === undefined)
      bad.push(`${tag}: Today ${String(was)}->${String(now)}, no boundary`)
    else {
      const editedAfter = w2.happened.checkIns.find((c) => same(c, edited))
      if (boundary.at !== now)
        bad.push(`${tag}: at ${String(boundary.at)}, Today ${String(now)}`)
      if (boundary.meets !== (now === editedAfter?.from))
        bad.push(`${tag}: meets ${String(boundary.meets)}`)
      const cut = reviewEvidence(w2).cutoff(prev2)
      if ((boundary.cut !== null) !== (cut === now))
        bad.push(`${tag}: cut ${String(boundary.cut)}`)
    }
  } else if (boundary !== undefined)
    bad.push(`${tag}: boundary but Today unchanged`)
  // Keeping the earlier end: after both saves, Today shows it as before up
  // to the old start, and nothing said from there to the new start.
  const keep =
    boundary === undefined ? null : keptEndOf(boundary, edited, w1, outcome)
  if (boundary !== undefined && keep !== null) {
    const out2 = outcomeOf(keep, null, w2, null, boundary.was)
    const w3 = worldOf(
      [...saved, ...recordsOf(out2, keep, saved, stamp(NOW))],
      recorded
    )
    const prev3 = w3.happened.checkIns.find((c) => same(c, prev))
    if (prev3 === undefined) return [...bad, `${tag}: kept report gone`]
    const s3 = shown(w3, prev3)
    if (s3.join() !== s1.filter((m) => m < edited.from).join())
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
    const starts = [0, 15, 30, 45, 50, 70, 95, 110, 130, 160, 200, 230, 260]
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
    let linked = 0
    for (const before of ["drive", "other"] as const)
      for (const old of [60, 100])
        for (const extra of extras)
          for (const from of starts)
            for (const until of [from + 15, from + 60, "going" as const]) {
              cases++
              const found = check(before, old, extra, from, until)
              if (found === null) continue
              linked++
              bad.push(...found)
            }
    expect(cases).toBeGreaterThan(1500)
    // Most cases link the report before to the edited one: none passes vacuously.
    expect(linked).toBeGreaterThan(cases / 2)
    expect(bad).toEqual([])
  })
})
