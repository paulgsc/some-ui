import { describe, expect, it } from "vitest"

import { blocksOf } from "@/lib/clock/blocks"
import {
  askOf,
  changesOf,
  leavesGap,
  outcomeOf,
  recordsOf,
} from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { dayView, modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { liveNow, observed } from "@/lib/clock/observed"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { gaps } from "@/lib/clock/reckon"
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
  // Claim: Today keeps live and timely reports whole; only a late successor
  // can leave the preceding inferred tail unconfirmed.
  // Family: routine target, usual work and drive fallback; successor absent,
  // inside, at or beyond the margin; scheduled work, explicit spans, app evidence.
  // Proof: exercise the Today projection and the review/keep path.
  const viewOf = (w: ReturnType<typeof world>): ReturnType<typeof dayView> =>
    dayView(
      MON,
      { ...fold([]), happened: w.happened, facts: w.facts },
      w.now,
      w.policy
    )

  it.each([
    ["routine", "home/wake/in-bed", "rest", 30],
    ["work", "work/working", "work", 120],
    ["drive", "car", "drive", 30],
  ] as const)(
    "cuts %s only beyond expectation plus the policy margin",
    (_label, mode, kind, length) => {
      const from = at(MON, 6)
      // Supply a learned work expectation with three real, bounded past runs.
      const earlier =
        kind === "work"
          ? [1, 2, 3].map((d) =>
              said({ kind, mode, from: at(MON - d, 6), until: at(MON - d, 8) })
            )
          : []
      const margin = CLOCK_POLICY.reviewGraceMinutes
      const end = from + length
      for (const after of [margin - 5, margin, margin + 1, margin + 5]) {
        const next = said({
          kind: "other",
          from: end + after,
          recordedAt: end + after + 90,
        })
        const current = said({ kind, mode, from })
        const w = world(
          next.recordedAt + 1,
          { checkIns: [...earlier, current, next] },
          { shiftOn: () => null }
        )
        const projection = reviewEvidence(w)
        const first = blocksOf(viewOf(w)).find((block) => block.from === from)
        expect(projection.cutoff(current), String(after)).toBe(
          after > margin ? end : null
        )
        expect(projection.at(end), String(after)).toMatchObject(
          after > margin ? { src: "none" } : { src: "said", checkIn: current }
        )
        expect(first?.endUnconfirmed, String(after)).toBe(
          after > margin ? true : undefined
        )
      }
    }
  )

  it("keeps a longer scheduled workday whole even with a four-hour learned usual", () => {
    const start = at(MON, 9)
    const finish = at(MON, 17, 30)
    const mode = "work/working"
    const past = [1, 2, 3].map((d) =>
      said({ kind: "work", mode, from: at(MON - d, 9), until: at(MON - d, 13) })
    )
    const work = said({ kind: "work", mode, from: start })
    const driving = said({ kind: "drive", mode: "car", from: finish })
    const w = world(
      finish + 5,
      { checkIns: [...past, work, driving] },
      {
        shiftOn: (d) =>
          d === MON
            ? { from: start, until: finish, source: "timesheet" }
            : null,
      }
    )
    expect(
      blocksOf(viewOf(w)).find((block) => block.from === start)
    ).toMatchObject({ source: "said", until: finish })
    expect(reviewEvidence(w).cutoff(work)).toBeNull()
  })

  it("keeps the 6:00 to 6:50 routine transition and the live 6:50 report through 7:30", () => {
    const inBed = said({
      kind: "rest",
      mode: "home/wake/in-bed",
      from: at(MON, 6),
    })
    const washing = said({
      kind: "rest",
      mode: "home/wake/wash",
      from: at(MON, 6, 50),
    })
    const w = world(at(MON, 7, 30), { checkIns: [inBed, washing] })
    const blocks = blocksOf(viewOf(w))
    expect(blocks.find((b) => b.from === inBed.from)).toMatchObject({
      source: "said",
      until: washing.from,
    })
    const live = blocks.find((b) => b.from === washing.from)
    expect(live).toMatchObject({ source: "said", until: w.now })
    expect(live?.endUnconfirmed).toBeUndefined()
    expect(liveNow(w)).toMatchObject({ src: "said", checkIn: washing })
  })

  it("lets a shift that vouches for work set its expectation with no learned usual", () => {
    const work = said({ kind: "work", mode: "work/working", from: at(MON, 15) })
    const shiftOn = (
      d: number
    ): ReturnType<ReturnType<typeof world>["facts"]["shiftOn"]> =>
      d === MON
        ? { from: at(MON, 9), until: at(MON, 17), source: "timesheet" }
        : null
    for (const [next, cut] of [
      [at(MON, 18), null],
      [at(MON, 18, 30), at(MON, 17)],
    ] as const) {
      const w = world(
        at(MON, 19),
        { checkIns: [work, said({ kind: "other", from: next })] },
        { shiftOn }
      )
      expect(reviewEvidence(w).cutoff(work), String(next)).toBe(cut)
    }
  })

  it("holds a gap review that reaches into the shift beside it, not one inside the gap", () => {
    const w = world(at(MON, 19))
    const changesFor = (
      since: number,
      until: number
    ): ReturnType<typeof changesOf> =>
      changesOf(
        outcomeOf(
          { kind: "rest", since, until, via: "tap", note: "" },
          null,
          w,
          null
        ),
        w,
        null
      )
    expect(leavesGap(changesFor(at(MON, 17, 30), at(MON, 18)))).toBe(false)
    expect(leavesGap(changesFor(at(MON, 16, 30), at(MON, 18)))).toBe(true)
  })

  it("cuts a report a recorded session ended late, and not one that ran to its cap", () => {
    const current = said({ kind: "drive", mode: "car", from: drive })
    const none = { shiftOn: (): null => null }
    const ended = world(
      at(MON, 11),
      {
        checkIns: [current],
        recorded: [
          {
            from: at(MON, 10),
            minutes: 10,
            practice: "topik",
            reached: "finished",
          },
        ],
      },
      none
    )
    expect(reviewEvidence(ended).cutoff(current)).toBe(drive + 30)
    const capped = world(at(MON, 13), { checkIns: [current] }, none)
    expect(reviewEvidence(capped).cutoff(current)).toBeNull()
  })

  it("gaps, which Fill in and the deck read, include the cut tail", () => {
    const w = world(
      later + 15,
      {
        checkIns: [
          said({ kind: "drive", mode: "car", from: drive }),
          said({ kind: "work", from: later }),
        ],
      },
      { shiftOn: () => null }
    )
    expect(gaps(MON, w)).toContainEqual({ from: drive + 30, until: later })
  })

  it("holds a gap review over a report that starts off the grid, and ends the gap there", () => {
    const w = world(
      at(MON, 11),
      {
        checkIns: [
          said({ kind: "drive", mode: "car", from: drive }),
          said({ kind: "work", from: at(MON, 10, 47) }),
        ],
      },
      { shiftOn: () => null }
    )
    const changes = changesOf(
      outcomeOf(
        {
          kind: "rest",
          since: at(MON, 9),
          until: at(MON, 10, 50),
          via: "tap",
          note: "",
        },
        null,
        w,
        null
      ),
      w,
      null
    )
    expect(changes).toContainEqual(
      expect.objectContaining({
        k: "replaces",
        overlap: { from: at(MON, 10, 47), until: at(MON, 10, 50) },
      })
    )
    expect(leavesGap(changes)).toBe(true)
    expect(gaps(MON, w)).toContainEqual({
      from: drive + 30,
      until: at(MON, 10, 47),
    })
  })

  it("previews a run that comes back off the grid, where a session ends", () => {
    const work = said({ kind: "work", from: at(MON, 9), until: at(MON, 12) })
    const w = world(at(MON, 13), {
      checkIns: [work],
      recorded: [
        {
          from: at(MON, 10),
          minutes: 16,
          practice: "topik",
          reached: "finished",
        },
        {
          from: at(MON, 10, 19),
          minutes: 30,
          practice: "topik",
          reached: "finished",
        },
      ],
    })
    const changes = changesOf(
      outcomeOf(
        {
          kind: "rest",
          since: at(MON, 9),
          until: at(MON, 12),
          via: "tap",
          note: "",
        },
        null,
        w,
        null
      ),
      w,
      null
    )
    expect(
      changes.flatMap((c) => (c.k === "replaces" ? [c.overlap] : []))
    ).toEqual([
      { from: at(MON, 9), until: at(MON, 10) },
      { from: at(MON, 10, 16), until: at(MON, 10, 19) },
      { from: at(MON, 10, 49), until: at(MON, 12) },
    ])
  })

  it("previews each run of a report a recorded session splits", () => {
    const work = said({ kind: "work", from: at(MON, 9), until: at(MON, 12) })
    const w = world(at(MON, 13), {
      checkIns: [work],
      recorded: [
        {
          from: at(MON, 10),
          minutes: 30,
          practice: "topik",
          reached: "finished",
        },
      ],
    })
    const changes = changesOf(
      outcomeOf(
        {
          kind: "rest",
          since: at(MON, 9),
          until: at(MON, 12),
          via: "tap",
          note: "",
        },
        null,
        w,
        null
      ),
      w,
      null
    )
    expect(changes.filter((c) => c.k === "replaces")).toEqual([
      {
        k: "replaces",
        was: work,
        overlap: { from: at(MON, 9), until: at(MON, 10) },
      },
      {
        k: "replaces",
        was: work,
        overlap: { from: at(MON, 10, 30), until: at(MON, 12) },
      },
    ])
  })

  it("does not cut a live report or treat a saved future or bounded report as a successor", () => {
    const current = said({ kind: "drive", mode: "car", from: drive })
    const w = world(
      later,
      {
        checkIns: [
          current,
          said({ kind: "rest", from: at(MON, 9), until: at(MON, 9, 15) }),
          said({ kind: "work", from: later + 5 }),
        ],
      },
      { shiftOn: () => null }
    )
    expect(reviewEvidence(w).cutoff(current)).toBeNull()
    expect(reviewEvidence(w).at(later - 5)).toMatchObject({
      src: "said",
      checkIn: current,
    })
  })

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
    const evidence = reviewEvidence(after.world).at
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
    const evidence = reviewEvidence(w).at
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
