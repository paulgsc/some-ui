import { describe, expect, it } from "vitest"

import type { Slot } from "@/lib/clock/cost"
import { costOf, slotsAhead, slotsOf, weekShort } from "@/lib/clock/cost"
import type { DayView } from "@/lib/clock/day"
import { nowFace } from "@/lib/clock/now-face"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import type { CheckIn, Day, DayPlan, Happened, Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

import { at, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift; Korean planned 19:00–20:00, interview 20:00–21:00. */
const WED: Day = 2 + 7 * 4

/** Today's view at `now`, its kept plan `cells` (the one Clock would make, unless given). */
function today(w: World, cells?: DayPlan): DayView {
  const day = dayOf(w.now)
  const shown = cells ?? plan(day, w.facts, w.policy)
  return {
    day,
    when: "today",
    kept: { day, v: 1, madeAt: at(day, 6), cells: shown },
    shown,
    world: w,
  }
}

/** A cleaning said on the dial, half an hour, `back` days before WED. */
const cleaned = (back: number): CheckIn =>
  said({
    from: at(WED - back, 19),
    until: at(WED - back, 19, 30),
    kind: "other",
    via: "dial",
    mode: "home/clean",
  })

/** Cleaning since `from`, on a day its usual half hour is learned. */
const cleaning = (from: Minute): Partial<Happened> => ({
  checkIns: [
    cleaned(1),
    cleaned(2),
    cleaned(3),
    said({ from, kind: "other", via: "dial", mode: "home/clean" }),
  ],
})

const view = (now: Minute, happened: Partial<Happened> = {}): DayView =>
  today(world(now, happened))

const KOREAN: Slot = {
  practice: "topik",
  from: at(WED, 19),
  until: at(WED, 20),
}

describe("CLL13: an overrun costs the planned slot it pushes back, else the week it squeezes (C2202)", () => {
  it("names the slot starting within the reach of now", () => {
    const v = view(at(WED, 18, 40), cleaning(at(WED, 18)))
    expect(costOf(v, null)).toEqual({ k: "slot", slot: KOREAN })
    const face = nowFace(v, false)
    expect(face.live?.pill).toEqual({
      case: "costly",
      of: "usual",
      cost: { k: "slot", slot: KOREAN },
    })
  })

  it("looks no further ahead than the task's own measure", () => {
    // Korean at 19:00 is twenty minutes off: within half an hour, not five.
    const v = view(at(WED, 18, 40), cleaning(at(WED, 18)))
    expect(costOf(v, null, 30)).toEqual({ k: "slot", slot: KOREAN })
    expect(costOf(v, null, 5)).toBeNull()
  })

  it("on the face, looks no further than a short step's target", () => {
    // Teeth, a five-minute target, since 18:30: Korean at 19:00 is past its reach.
    const v = view(at(WED, 18, 40), {
      checkIns: [
        said({
          from: at(WED, 18, 30),
          kind: "other",
          via: "dial",
          mode: "home/sleep/prepare/teeth",
        }),
      ],
    })
    expect(nowFace(v, false).live?.pill).toEqual({ case: "calm", of: "target" })
  })

  it("reads today's plan as shown when none was kept", () => {
    const v = view(at(WED, 18, 40), cleaning(at(WED, 18)))
    expect(costOf({ ...v, kept: null }, null)).toEqual({
      k: "slot",
      slot: KOREAN,
    })
    // Ended now or in half an hour, the plan shown re-plans the same way.
    const skips = [{ hour: at(WED, 19), practice: "topik" as const, why: "" }]
    const skipped = view(at(WED, 18, 40), { ...cleaning(at(WED, 18)), skips })
    expect(costOf({ ...skipped, kept: null }, null)).toBeNull()
  })

  it("stays calm with the next slot past the reach and the week whole", () => {
    const v = view(at(WED, 18, 20), cleaning(at(WED, 17, 40)))
    expect(costOf(v, null)).toBeNull()
    expect(nowFace(v, false).live?.pill).toEqual({ case: "calm", of: "usual" })
  })

  it("is no cost to the practice under way: its own slot is it", () => {
    const v = view(at(WED, 18, 40))
    expect(costOf(v, "topik")).toBeNull()
  })

  it("passes over a skipped slot; the week it left short is no cost of going on", () => {
    const skips = [{ hour: at(WED, 19), practice: "topik" as const, why: "" }]
    const v = view(at(WED, 18, 40), { ...cleaning(at(WED, 18)), skips })
    expect(slotsAhead(v).map((s) => s.practice)).toEqual(["interview"])
    expect(weekShort(v)).toBe(1)
    expect(costOf(v, null)).toBeNull()
  })

  it("stays calm after the day's practice was missed: going on squeezes nothing more", () => {
    // 21:30: Korean at 19:00 and interview at 20:00 both passed undone.
    const v = view(at(WED, 21, 30), cleaning(at(WED, 20, 30)))
    expect(weekShort(v)).toBe(2)
    expect(costOf(v, null)).toBeNull()
    expect(nowFace(v, false).live?.pill).toEqual({ case: "calm", of: "usual" })
  })

  it("squeezes the week when going on takes the last free hour a re-plan had", () => {
    // The weekly drama fills 21:00, an errand 22:00–23:00, and the kept plan has no Korean at 19:00:
    // ended now, a re-plan puts practice at 19:00 and 20:00; at 19:10, only 20:00.
    const errand = {
      id: "e1",
      kind: "errand" as const,
      note: "",
      from: at(WED, 22),
      until: at(WED, 23),
    }
    const w = world(at(WED, 18, 40), cleaning(at(WED, 18)), {
      events: [errand],
    })
    const cells = plan(WED, w.facts, w.policy).map((c, i) =>
      i >= (19 * 60) / 5 && i < (20 * 60) / 5 ? null : c
    )
    const v = today(w, cells)
    expect(costOf(v, null)).toEqual({ k: "week", of: "practice", short: 1 })
    expect(costOf(v, "interview")).toBeNull()
  })

  it("is no cost to a slot whose practice is done today, which no longer waits", () => {
    const recorded = [
      {
        practice: "topik" as const,
        reached: "finished" as const,
        from: at(WED, 7),
        minutes: 45,
      },
    ]
    const v = view(at(WED, 18, 40), { ...cleaning(at(WED, 18)), recorded })
    expect(slotsAhead(v).map((s) => s.practice)).toEqual(["interview"])
    expect(costOf(v, null)).toBeNull()
  })

  it("counts a sitting already done against the day's dose", () => {
    const skips = [{ hour: at(WED, 19), practice: "topik" as const, why: "" }]
    const recorded = [
      {
        practice: "topik" as const,
        reached: "finished" as const,
        from: at(WED, 7),
        minutes: 45,
      },
    ]
    const v = view(at(WED, 18, 40), { skips, recorded })
    expect(weekShort(v)).toBe(0)
  })
})

describe("CLL14: each planned hour is a slot of its own, as a skip names it (C2202)", () => {
  it("splits two hours of one practice side by side, so skipping one leaves the other", () => {
    const w = world(at(WED, 6))
    const cells: DayPlan = plan(WED, w.facts, w.policy).map((c) =>
      c?.k === "planned" ? { k: "planned", practice: "topik" } : c
    )
    expect(slotsOf(cells, WED)).toEqual([
      { practice: "topik", from: at(WED, 19), until: at(WED, 20) },
      { practice: "topik", from: at(WED, 20), until: at(WED, 21) },
    ])
    const skips = [{ hour: at(WED, 19), practice: "topik" as const, why: "" }]
    const v = today(world(at(WED, 18, 40), { skips }), cells)
    expect(slotsAhead(v)).toEqual([
      { practice: "topik", from: at(WED, 20), until: at(WED, 21) },
    ])
  })
})
