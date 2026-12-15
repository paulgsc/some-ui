import { describe, expect, it } from "vitest"

import type { DayView, Stamp } from "@/lib/clock/day"
import { modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { withSeed } from "@/lib/clock/mode-schema"
import { SEED } from "@/lib/clock/mode-seed"
import { SEED_TREE, treeOf } from "@/lib/clock/modes"
import { nowFace } from "@/lib/clock/now-face"
import type { Proposal } from "@/lib/clock/now-say"
import {
  changeLayer,
  checkStart,
  choicesAt,
  firstTaskUnder,
  layersOf,
  layersOfProposal,
  leavingOf,
  proposalOf,
  reportedOf,
} from "@/lib/clock/now-say"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { CheckIn, Happened } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

import { at, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift. */
const WED = 2 + 7 * 4

function today(w: World): DayView {
  const day = dayOf(w.now)
  return {
    day,
    when: "today",
    kept: null,
    shown: plan(day, w.facts, w.policy),
    world: w,
  }
}

const dial = (
  mode: NonNullable<CheckIn["mode"]>,
  from: number,
  until?: number
): CheckIn =>
  said({
    from,
    ...(until === undefined ? {} : { until }),
    kind: SEED_TREE.kindOf(mode),
    via: "dial",
    mode,
  })

/** The face, the report and Clock's proposal at `now` over `happened`. */
function now(
  t: number,
  happened: Partial<Happened> = {},
  placeNow: "home" | "car" | null = null
): {
  w: World
  face: ReturnType<typeof nowFace>
  reported: ReturnType<typeof reportedOf>
  proposal: Proposal
} {
  const w = world(t, happened)
  const face = nowFace(today(w), placeNow)
  const reported = reportedOf(w, face)
  return {
    w,
    face,
    reported,
    proposal: proposalOf(face, w, reported, placeNow),
  }
}

describe("NS1: the layers are the modes tree's path", () => {
  it("draws a task as its path's prefixes, place first", () => {
    expect(layersOf("home/wake/in-bed")).toEqual([
      "home",
      "home/wake",
      "home/wake/in-bed",
    ])
    expect(layersOf("home/eat")).toEqual(["home", "home/eat"])
  })

  it("draws a task that is a place of its own as the place, then what is done there", () => {
    expect(layersOf("car")).toEqual(["car", "car"])
    const p: Proposal = {
      task: "car",
      sources: ["sensed", "guessed"],
      basis: { k: "none" },
    }
    expect(layersOfProposal(p, SEED_TREE).map((l) => l.role)).toEqual([
      "place",
      "activity",
    ])
  })

  it("names each layer's role: a routine and its step, a kind and its activity", () => {
    const roles = (
      task: Parameters<typeof firstTaskUnder>[0]
    ): ReadonlyArray<string> =>
      layersOfProposal(
        {
          task: firstTaskUnder(task, SEED_TREE),
          sources: [],
          basis: { k: "none" },
        },
        SEED_TREE
      ).map((l) => l.role)
    expect(roles("home/wake")).toEqual(["place", "routine", "step"])
    expect(roles("home/study")).toEqual(["place", "kind", "activity"])
    expect(roles("home/sleep/prepare")).toEqual([
      "place",
      "kind",
      "routine",
      "step",
    ])
  })
})

describe("NS2: a layer changed offers only the ring under the layers kept, and guesses the rest again", () => {
  const p: Proposal = {
    task: "home/wake/in-bed",
    sources: ["sensed", "guessed", "guessed"],
    basis: { k: "none" },
  }

  it("offers the ring under the layers before it", () => {
    expect(choicesAt(p.task, 0, SEED_TREE)).toEqual(SEED_TREE.ringOf(null))
    expect(choicesAt(p.task, 1, SEED_TREE)).toEqual(SEED_TREE.ringOf("home"))
    expect(choicesAt(p.task, 2, SEED_TREE)).toEqual(
      SEED_TREE.ringOf("home/wake")
    )
    expect(choicesAt("car", 1, SEED_TREE)).toEqual(["car"])
  })

  it("keeps the layers before, marks the one changed, guesses those after", () => {
    expect(changeLayer(p, 2, "home/wake/wash", SEED_TREE)).toEqual({
      ...p,
      basis: { k: "changed", was: p.task, why: p.basis },
      task: "home/wake/wash",
      sources: ["sensed", "guessed", "changed"],
    })
    expect(changeLayer(p, 1, "home/study", SEED_TREE)).toEqual({
      ...p,
      basis: { k: "changed", was: p.task, why: p.basis },
      task: "home/study/topik",
      sources: ["sensed", "changed", "guessed"],
    })
    expect(changeLayer(p, 0, "car", SEED_TREE)).toEqual({
      ...p,
      basis: { k: "changed", was: p.task, why: p.basis },
      task: "car",
      sources: ["changed", "guessed"],
    })
  })

  it("keeps what Clock first guessed, however many layers change", () => {
    const once = changeLayer(p, 1, "home/study", SEED_TREE)
    expect(
      changeLayer(once, 2, "home/study/interview", SEED_TREE).basis
    ).toEqual({
      k: "changed",
      was: "home/wake/in-bed",
      why: { k: "none" },
    })
  })

  it("refuses a choice outside the ring, and leaves the same choice as it was", () => {
    expect(changeLayer(p, 2, "home/study/topik", SEED_TREE)).toBe(p)
    expect(changeLayer(p, 1, "home/wake", SEED_TREE)).toBe(p)
  })
})

describe("NS3: Clock proposes from what it knows, and the place sensed wins over a guess elsewhere", () => {
  it("takes the plan's guess under way, then what usually follows the last report", () => {
    // A drive said an hour ago: past the policy's half hour.
    const { w, face, reported, proposal } = now(at(WED, 7, 30), {
      checkIns: [dial("car", at(WED, 6, 30))],
    })
    expect(reported?.stale).toBe(true)
    expect(proposal.basis).toMatchObject({ k: "plan" })
    // With nothing planned now, what follows the drive on its ring.
    const bare = proposalOf(
      { ...face, next: null, guess: null },
      w,
      reported,
      null
    )
    expect(bare.basis).toEqual({ k: "after", task: "car" })
    expect(bare.task).toBe(firstTaskUnder("work", SEED_TREE))
  })

  it("after a task hidden since, puts forward its ring from the first (#3965)", () => {
    const { w, face, reported } = now(at(WED, 11, 0), {
      checkIns: [dial("out/errand", at(WED, 9, 0))],
    })
    const hidden = treeOf(
      withSeed({
        ...SEED,
        places: SEED.places.map((p) =>
          p.id === "out"
            ? {
                ...p,
                cycle: (p.cycle ?? []).map((n) =>
                  n.id === "errand" ? { ...n, hidden: true as const } : n
                ),
              }
            : p
        ),
      })
    )
    const bare = proposalOf(
      { ...face, next: null, guess: null },
      { ...w, policy: { ...w.policy, modes: hidden } },
      reported,
      null
    )
    expect(bare.basis).toEqual({ k: "after", task: "out/errand" })
    expect(bare.task).toBe("out/appointment")
  })

  it("after a task whose routine was hidden since, puts forward nothing under it (Codex on #3968)", () => {
    const { w, face, reported } = now(at(WED, 21, 0), {
      checkIns: [dial("home/sleep/prepare/teeth", at(WED, 20, 0))],
    })
    const hidden = treeOf(
      withSeed({
        ...SEED,
        places: SEED.places.map((p) =>
          p.id === "home"
            ? {
                ...p,
                cycle: (p.cycle ?? []).map((n) =>
                  n.id === "sleep"
                    ? {
                        ...n,
                        cycle: (n.cycle ?? []).map((c) =>
                          c.id === "prepare"
                            ? { ...c, hidden: true as const }
                            : c
                        ),
                      }
                    : n
                ),
              }
            : p
        ),
      })
    )
    const bare = proposalOf(
      { ...face, next: null, guess: null },
      { ...w, policy: { ...w.policy, modes: hidden } },
      reported,
      null
    )
    expect(bare.task).toBe("home/sleep/asleep")
    expect(hidden.tasks).toContain(bare.task)
  })

  it("gives a guess at another place than the one sensed way to the place", () => {
    const { proposal } = now(
      at(WED, 7, 30),
      { checkIns: [dial("car", at(WED, 6, 30))] },
      "car"
    )
    expect(proposal.basis).toEqual({ k: "place", place: "car" })
    expect(proposal.sources).toEqual(["sensed", "guessed"])
  })

  it("proposes the fact a report ran into, the report kept as said (#3900)", () => {
    const { reported, proposal } = now(at(WED, 9, 20), {
      checkIns: [dial("car", at(WED, 8, 35))],
    })
    expect(reported?.stale).toBe(true)
    expect(proposal.task).toBe("work/working")
    expect(proposal.basis).toMatchObject({ k: "fact", since: at(WED, 9) })
  })

  it("names the car as sensed, never the drive", () => {
    const { proposal } = now(at(WED - 2, 23, 30), {}, "car")
    expect(proposal.task).toBe("car")
    expect(proposal.sources).toEqual(["sensed", "guessed"])
  })
})

describe("NS4: a report holds still; only the guess moves on", () => {
  it("keeps a report in time as what is under way, and one past its expected end as stale", () => {
    const clean = dial("home/clean", at(WED, 19))
    expect(now(at(WED, 19, 20), { checkIns: [clean] }).reported).toMatchObject({
      stale: false,
      expectedEnd: null,
    })
    const drive = dial("car", at(WED - 2, 20))
    const late = now(at(WED - 2, 20, 45), { checkIns: [drive] }).reported
    expect(late).toMatchObject({
      stale: true,
      expectedEnd: at(WED - 2, 20, 30),
    })
    expect(late?.checkIn.until).toBeUndefined()
  })
})

describe("NS5: a start is checked against what is beside it, per intent", () => {
  const evening = at(WED - 2, 21, 7)
  const clean = dial("home/clean", evening - 27)

  it("says a start now ends the report under way there, after it began", () => {
    const { w, reported } = now(evening, { checkIns: [clean] })
    expect(
      checkStart({ k: "say", task: "home/eat" }, evening, w, reported)
    ).toEqual({
      k: "ok",
      at: evening,
      ends: { k: "at", checkIn: clean },
      before: null,
    })
    expect(
      checkStart({ k: "say", task: "home/eat" }, evening - 30, w, reported)
    ).toEqual({ k: "early", after: evening - 27 })
    expect(
      checkStart({ k: "say", task: "home/clean" }, evening, w, reported)
    ).toEqual({ k: "same" })
  })

  it("leaves a stale report's end unknown past its expectation and Today's grace", () => {
    const drive = dial("car", at(WED - 2, 18))
    const { w, reported } = now(evening, { checkIns: [drive] })
    const check = checkStart(
      { k: "say", task: "home/eat" },
      evening,
      w,
      reported
    )
    expect(check).toMatchObject({ k: "ok", ends: { k: "unknown" } })
  })

  it("refuses a time before yesterday began or after now", () => {
    const { w } = now(evening)
    const say = { k: "say", task: "home/eat" } as const
    expect(checkStart(say, evening + 1, w, null)).toEqual({ k: "outside" })
    expect(checkStart(say, (dayOf(evening) - 1) * DAY - 1, w, null)).toEqual({
      k: "outside",
    })
  })

  it("never writes over another entry, said or recorded, and names it", () => {
    const eat = dial("home/eat", evening - 37, evening - 17)
    const { w } = now(evening, {
      checkIns: [eat],
      recorded: [
        {
          practice: "topik",
          from: evening - 120,
          minutes: 20,
          reached: "finished",
        },
      ],
    })
    const check = checkStart(
      { k: "say", task: "home/clean" },
      evening - 30,
      w,
      null
    )
    expect(check.k).toBe("overlaps")
    if (check.k === "overlaps")
      expect(check.with.map((k) => k.held.src)).toEqual(["said"])
    expect(
      checkStart({ k: "say", task: "home/clean" }, evening - 110, w, null).k
    ).toBe("overlaps")
  })

  it("edits a start in its place, naming the open report before it as ending there", () => {
    const eat = dial("home/eat", evening - 60)
    const { w, reported } = now(evening, { checkIns: [eat, clean] })
    expect(
      checkStart({ k: "edit", checkIn: clean }, evening - 32, w, reported)
    ).toEqual({
      k: "ok",
      at: evening - 32,
      ends: null,
      before: { k: "ends", checkIn: eat, at: evening - 32 },
    })
    expect(
      checkStart({ k: "edit", checkIn: clean }, evening - 61, w, reported)
    ).toEqual({ k: "early", after: evening - 60 })
  })

  it("keeps an edit of a closed entry before its end", () => {
    const eat = dial("home/eat", evening - 60, evening - 40)
    const { w } = now(evening, { checkIns: [eat] })
    expect(
      checkStart({ k: "edit", checkIn: eat }, evening - 40, w, null)
    ).toEqual({ k: "pastEnd", until: evening - 40 })
  })
})

describe("NS6: a start leaves a routine only from when its step under way began (C2188)", () => {
  it("lists the steps still to do, and finishes nothing for an earlier start", () => {
    const night = at(WED - 2, 21, 7)
    const { face } = now(night, {
      checkIns: [
        dial("home/sleep/prepare/teeth", night - 17, night - 11),
        dial("home/sleep/prepare/bathe", night - 11),
      ],
    })
    expect(leavingOf(face, night)).toEqual({
      routine: "home/sleep/prepare",
      start: night - 17,
      undone: ["home/sleep/prepare/clothes", "home/sleep/prepare/bed"],
    })
    expect(leavingOf(face, night - 12)).toBeNull()
  })
})

describe("NS8: a report past its cap stays as said, and saying it again is a new start", () => {
  it("keeps the last open report, ends it at a time not said, and takes the same task again", () => {
    const t = at(WED - 2, 18, 30)
    const study = dial("home/study/topik", at(WED - 2, 14))
    const { w, reported } = now(t, { checkIns: [study] })
    expect(reported).toMatchObject({ checkIn: study, live: false, stale: true })
    expect(
      checkStart({ k: "say", task: "home/study/topik" }, t, w, reported)
    ).toMatchObject({ k: "ok", ends: { k: "unknown" } })
  })

  it("never brings back a report something was said after, even a span said afterwards", () => {
    const x = dial("home/clean", at(WED - 2, 8))
    const y = dial("home/eat", at(WED - 2, 13), at(WED - 2, 14))
    expect(now(at(WED - 2, 16), { checkIns: [x, y] }).reported).toBeNull()
  })

  it("never brings back a report work said since came after, its shift over (Codex on #3940)", () => {
    const clean = dial("home/clean", at(WED, 0, 30))
    const work = dial("work/working", at(WED, 9, 30))
    expect(now(at(WED, 20), { checkIns: [clean, work] }).reported).toBeNull()
  })

  it("never brings back a report a session recorded since came after (Codex on #3940)", () => {
    const clean = dial("home/clean", at(WED - 2, 14))
    const { reported } = now(at(WED - 2, 18, 30), {
      checkIns: [clean],
      recorded: [
        {
          practice: "topik",
          from: at(WED - 2, 18, 15),
          minutes: 15,
          reached: "finished",
        },
      ],
    })
    expect(reported).toBeNull()
  })

  it("leaves out a report a fact vouched for, or one a later saying ended", () => {
    // Work said in the shift ends with it: Clock knows its end.
    const work = dial("work/working", at(WED, 9, 30))
    expect(now(at(WED, 18), { checkIns: [work] }).reported).toBeNull()
    // A drive the next saying ended is not the last thing said.
    const t = at(WED - 2, 23)
    const drive = dial("car", at(WED - 2, 18))
    const eat = dial("home/eat", at(WED - 2, 18, 40), at(WED - 2, 19))
    expect(now(t, { checkIns: [drive, eat] }).reported?.checkIn).not.toBe(eat)
  })
})

describe("NS9: overlaps are read to the minute, and a stale task may be said again (Codex on #3940)", () => {
  it("finds a one-minute saying between five-minute steps", () => {
    const t = at(WED - 2, 20, 10)
    const brief = dial("home/eat", at(WED - 2, 20, 1), at(WED - 2, 20, 2))
    const { w } = now(t, { checkIns: [brief] })
    const check = checkStart(
      { k: "say", task: "home/clean" },
      at(WED - 2, 20),
      w,
      null
    )
    expect(check).toMatchObject({
      k: "overlaps",
      with: [{ from: at(WED - 2, 20, 1), until: at(WED - 2, 20, 2) }],
    })
  })

  it("lets the owner confirm Clock's guess of the same task once the report went stale", () => {
    const t = at(WED - 2, 20, 45)
    const drive = dial("car", at(WED - 2, 20))
    const { w, reported } = now(t, { checkIns: [drive] }, "car")
    expect(reported).toMatchObject({ live: true, stale: true })
    expect(checkStart({ k: "say", task: "car" }, t, w, reported)).toMatchObject(
      {
        k: "ok",
        ends: { k: "at", checkIn: drive },
      }
    )
    // Still in time, the same task is what is under way: not saved twice.
    const early = now(at(WED - 2, 20, 15), { checkIns: [drive] }, "car")
    expect(
      checkStart(
        { k: "say", task: "car" },
        at(WED - 2, 20, 15),
        early.w,
        early.reported
      )
    ).toEqual({ k: "same" })
  })
})

describe("NS10: an overlap is named for the minutes each entry really holds", () => {
  it("names a live report around a span said afterwards over part of it", () => {
    const t = at(WED - 2, 12)
    const live = dial("home/clean", at(WED - 2, 10))
    const span = dial("home/eat", at(WED - 2, 10, 30), at(WED - 2, 11))
    const { w } = now(t, { checkIns: [live, span] })
    // Said with no report taken as under way: both entries are in the way.
    const check = checkStart(
      { k: "say", task: "home/leisure" },
      at(WED - 2, 10, 15),
      w,
      null
    )
    expect(check.k).toBe("overlaps")
    if (check.k === "overlaps")
      expect(check.with.map(({ from, until }) => [from, until])).toEqual([
        [at(WED - 2, 10, 15), at(WED - 2, 10, 30)],
        [at(WED - 2, 10, 30), at(WED - 2, 11)],
        [at(WED - 2, 11), at(WED - 2, 12)],
      ])
  })
})

describe("NS11: the preview ends a report where Today does, a shift's end included (Codex on #3940)", () => {
  it("names work said in a shift as ending at the new start, though past its usual length", () => {
    const work = dial("work/working", at(WED, 9))
    const t = at(WED, 15)
    const { w, reported } = now(t, { checkIns: [work] })
    expect(reported?.boundary).toBe(at(WED, 17))
    expect(
      checkStart({ k: "say", task: "home/eat" }, t, w, reported)
    ).toMatchObject({ k: "ok", ends: { k: "at", checkIn: work } })
  })
})

describe("NS12: a backdated start ends a lapsed report where Today will (Codex on #3940)", () => {
  it("ends it at a start before its cap, and leaves it unsaid after", () => {
    const t = at(WED - 2, 20)
    const clean = dial("home/clean", at(WED - 2, 14))
    const { w, reported } = now(t, { checkIns: [clean] })
    expect(reported).toMatchObject({ live: false })
    expect(
      checkStart({ k: "say", task: "home/eat" }, at(WED - 2, 17), w, reported)
    ).toMatchObject({ k: "ok", ends: { k: "at", checkIn: clean } })
    expect(
      checkStart({ k: "say", task: "home/eat" }, at(WED - 2, 19), w, reported)
    ).toMatchObject({ k: "ok", ends: { k: "unknown", checkIn: clean } })
  })
})

describe("NS13: an edit names the report before it as Today will end it (Codex on #3940)", () => {
  it("leaves the report before unsaid once the new start is past its cap", () => {
    const clean = dial("home/clean", at(WED - 2, 14))
    const eat = dial("home/eat", at(WED - 2, 17))
    const { w } = now(at(WED - 2, 20), { checkIns: [clean, eat] })
    // Cleaning's cap is 18:00: a start at 19:00 does not end it there.
    expect(
      checkStart({ k: "edit", checkIn: eat }, at(WED - 2, 19), w, null)
    ).toMatchObject({ k: "ok", before: { k: "unknown", checkIn: clean } })
    // Before its cap, the boundary moves with the edit.
    expect(
      checkStart({ k: "edit", checkIn: eat }, at(WED - 2, 17, 30), w, null)
    ).toMatchObject({
      k: "ok",
      before: { k: "ends", checkIn: clean, at: at(WED - 2, 17, 30) },
    })
  })
})

describe("NS7: an edit finds its entry by its line, though another edit saved first (CLE1)", () => {
  it("never reads the entry's own newer version as something it would write over", () => {
    const t = at(WED - 2, 21, 7)
    const stamp = (id: string, now: number): Stamp => ({
      id,
      at: "2026-12-15T21:00:00.000Z",
      now,
    })
    const first = modeRecord(
      "home/clean",
      { from: t - 27 },
      [],
      stamp("a", t - 27)
    )
    // The editor opened on this version.
    const opened = fold([first]).happened.checkIns.at(0)
    if (opened === undefined) throw new Error("said")
    // Another editor saved a new start before this one did.
    const again = modeRecord(
      "home/clean",
      { from: t - 25 },
      [first],
      stamp("b", t - 20),
      { recordedAt: opened.recordedAt, seq: opened.seq }
    )
    const known = fold([first, again])
    const w: World = {
      facts: known.facts,
      happened: known.happened,
      policy: CLOCK_POLICY,
      now: t,
    }
    expect(
      checkStart({ k: "edit", checkIn: opened }, t - 22, w, null)
    ).toMatchObject({
      k: "ok",
      at: t - 22,
    })
  })
})
