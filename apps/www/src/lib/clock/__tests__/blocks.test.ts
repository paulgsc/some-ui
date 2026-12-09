import { describe, expect, it } from "vitest"

import { blocksOf } from "@/lib/clock/blocks"
import { checkInRecord, dayView, planToKeep } from "@/lib/clock/day"
import type { Stamp } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { DAY } from "@/lib/clock/types"

import { at } from "./world"

const TUE = 1
const stamp = (now: number, id: string): Stamp => ({
  id,
  at: "2026-12-07T09:00:00.000Z",
  now,
})

function recordsAt(now: number): Array<ClockRecord> {
  const out: Array<ClockRecord> = []
  const kept = planToKeep([], CLOCK_POLICY, stamp(at(TUE, 6), "p"))
  if (kept !== null) out.push(kept)
  out.push(
    {
      id: "w",
      kind: "shift",
      day: TUE,
      recordedAt: "2026-12-07T08:00:00.000Z",
      body: { from: at(TUE, 9), until: at(TUE, 17), source: "timesheet" },
    },
    checkInRecord(
      { kind: "rest", since: at(TUE, 18), note: "couch", via: "tap" },
      out,
      stamp(now, "c")
    )
  )
  return out
}

describe("CLT5: the timeline covers the day once, what happened before now and the plan after", () => {
  // A minute between the plan's five-minute steps.
  const now = at(TUE, 19, 32)
  const view = dayView(TUE, fold(recordsAt(now)), now, CLOCK_POLICY)
  const blocks = blocksOf(view)

  it("covers every minute of the day, in order, with no gap or overlap", () => {
    expect(blocks[0]?.from).toBe(TUE * DAY)
    expect(blocks.at(-1)?.until).toBe((TUE + 1) * DAY)
    for (let i = 1; i < blocks.length; i++)
      expect(blocks[i]?.from).toBe(blocks[i - 1]?.until)
  })

  it("says where each came from: the shift, what was said, and the plan ahead", () => {
    const at12 = blocks.find(
      (b) => b.from <= at(TUE, 12) && at(TUE, 12) < b.until
    )
    expect(at12).toMatchObject({
      label: "Work",
      source: "timesheet",
      past: true,
    })
    const said = blocks.find((b) => b.source === "said")
    expect(said).toMatchObject({ label: "Rest · couch", from: at(TUE, 18) })
    // The step holding now began before it, so it shows what happened.
    expect(said?.until).toBe(at(TUE, 19, 35))
    expect(blocks.filter((b) => b.from >= now).every((b) => !b.past)).toBe(true)
  })

  it("tags a stretch before now that nothing answers as not said", () => {
    const early = blocks.find((b) => b.from === TUE * DAY)
    expect(early).toMatchObject({ source: "not-said", past: true })
  })
})

describe("CLS3: a game from the season shows on Clock's day as from the NFL schedule", () => {
  it("is a fact on the timeline of its day, with Clock's guess around it", () => {
    const SUN = 6
    const game = {
      id: "401",
      label: "SEA at SF",
      kickoff: at(SUN, 13, 25),
      minutes: 195,
    }
    const view = dayView(SUN, fold([], [game]), at(SUN - 2, 12), CLOCK_POLICY)
    const during = blocksOf(view).find(
      (b) => b.from <= at(SUN, 14) && at(SUN, 14) < b.until
    )
    expect(during).toMatchObject({
      label: "SEA at SF",
      source: "schedule",
      past: false,
    })
    const before = blocksOf(view).find(
      (b) => b.from <= at(SUN, 12) && at(SUN, 12) < b.until
    )
    expect(before).toMatchObject({ source: "guess", label: "Game day" })
  })
})
