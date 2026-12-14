import { describe, expect, it } from "vitest"

import { blocksOf } from "@/lib/clock/blocks"
import { askOf, changesOf, outcomeOf, recordsOf } from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { dayView, modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { observed } from "@/lib/clock/observed"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { reviewEvidence } from "@/lib/clock/reporting"

import { at, said, world } from "./world"

const MON = 0
const drive = at(MON, 8)
const missed = at(MON, 8, 35)
const later = at(MON, 10, 45)
const stamp = (now: number, id: string): Stamp => ({
  now,
  id,
  at: "2026-12-14T19:00:00.000Z",
})

describe("CLRG1: a guessed continuation does not turn into a report or block reviewing a gap", () => {
  // Claim: a later report never promotes a stale inferred tail to a reported
  // activity on Today. A repair of that gap keeps only its reviewed span.
  // Family: no later report, later report before/at/after expectation, a bounded
  // report or independent fact/session sharing the interval.
  // Proof: drive the Today projection and its review/keep path with real records.
  it.each([null, 20, 30, 165])(
    "keeps the forecast boundary distinct from the next start (%s minutes)",
    (offset) => {
      const report = modeRecord(
        "car",
        { from: drive },
        [],
        stamp(drive, "drive")
      )
      const records: Array<ClockRecord> = [report]
      if (offset !== null) {
        const from = drive + offset
        records.push(
          modeRecord("work/working", { from }, records, stamp(from, "next"))
        )
      }
      const view = dayView(MON, fold(records), later + 15, CLOCK_POLICY)
      const blocks = blocksOf(view)
      const first = blocks.find((block) => block.from === drive)
      expect(first).toMatchObject({
        source: "said",
        endUnconfirmed: true,
        until: drive + Math.min(offset ?? 30, 30),
      })
      const middle = blocks.find(
        (block) => block.from <= missed && missed < block.until
      )
      if (offset === null || offset > 30)
        expect(middle).toMatchObject({ source: "not-said" })
      else expect(middle).toMatchObject({ source: "said", label: "Working" })
      expect(records[0]).toEqual(report)
    }
  )

  it("backs up an exact historical repair without replacing the expired drive or later shift", () => {
    const report = modeRecord("car", { from: drive }, [], stamp(drive, "drive"))
    const second = modeRecord(
      "work/working",
      { from: later },
      [report],
      stamp(later, "later")
    )
    const known = fold([report, second])
    const view = dayView(MON, known, later + 15, CLOCK_POLICY)
    const gap = blocksOf(view).find((b) => b.from <= missed && missed < b.until)
    if (gap === undefined) throw new Error("no gap at the missed check-in")
    expect(askOf(gap, view)).toMatchObject({ k: "past", said: null })
    expect(observed(missed, view.world)).toMatchObject({ src: "said" })
    const answer = {
      kind: "work",
      since: missed,
      until: missed + 10,
      via: "tap",
      note: "",
    } as const
    const outcome = outcomeOf(answer, null, view.world, null)
    expect(changesOf(outcome, view.world, null)).toEqual([])
    const added = recordsOf(
      outcome,
      answer,
      [report, second],
      stamp(later + 15, "repair")
    )
    const after = dayView(
      MON,
      fold([report, second, ...added]),
      later + 15,
      CLOCK_POLICY
    )
    const evidence = reviewEvidence(after.world)
    expect(evidence(missed)).toMatchObject({
      src: "said",
      checkIn: { kind: "work", until: missed + 10 },
    })
    expect(evidence(missed + 10)).toMatchObject({ src: "none" })
    expect(evidence(later)).toMatchObject({
      src: "said",
      checkIn: { mode: "work/working" },
    })
  })

  it("keeps explicit end times, schedule facts and practice evidence independent", () => {
    const w = world(later, {
      checkIns: [said({ kind: "drive", from: drive, until: at(MON, 8, 50) })],
      recorded: [
        { from: missed, minutes: 5, practice: "topik", reached: "finished" },
      ],
    })
    const evidence = reviewEvidence(w)
    expect(evidence(missed)).toMatchObject({ src: "practice" })
    expect(evidence(missed + 10)).toMatchObject({
      src: "said",
      checkIn: { until: at(MON, 8, 50) },
    })
    expect(evidence(at(MON, 9))).toMatchObject({
      src: "fact",
      cell: { source: "timesheet" },
    })
  })
})
