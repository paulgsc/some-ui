import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import { SEED } from "@/lib/clock/mode-seed"
import type { Task } from "@/lib/clock/modes"
import { treeOf } from "@/lib/clock/modes"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { remindOf, runsOf } from "@/lib/clock/remind"
import { policyOf } from "@/lib/clock/tune"
import type {
  CheckIn,
  Day,
  Minute,
  PlanAnswer,
  RemindProposal,
  StepMark,
} from "@/lib/clock/types"

import { at, said, world } from "./world"

const MON: Day = 28
const NOW = at(MON, 12)
const PREPARE = "home/sleep/prepare"
const TEETH: Task = "home/sleep/prepare/teeth"
const BATHE: Task = "home/sleep/prepare/bathe"

/** The seed with each of Getting ready for bed's steps named hidden. */
const hiding = (...ids: ReadonlyArray<string>): ReturnType<typeof treeOf> =>
  treeOf({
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
                        ? {
                            ...c,
                            cycle: (c.cycle ?? []).map((s) =>
                              ids.includes(s.id)
                                ? { ...s, hidden: true as const }
                                : s
                            ),
                          }
                        : c
                    ),
                  }
                : n
            ),
          }
        : p
    ),
  })

const dialled = (task: Task, from: Minute): CheckIn =>
  said({ from, until: from + 5, kind: "other", via: "dial", mode: task })

/** Six nights getting ready for bed from 22:00: teeth on the even ones only, a bath every night. */
const NIGHTS: ReadonlyArray<CheckIn> = Array.from({ length: 6 }, (_, i) => {
  const day = MON - 6 + i
  return i % 2 === 0
    ? [dialled(TEETH, at(day, 22)), dialled(BATHE, at(day, 22, 6))]
    : [dialled(BATHE, at(day, 22))]
}).flat()

const PROPOSAL: RemindProposal = {
  of: "remind",
  task: TEETH,
  missed: 3,
  ofRuns: 6,
}

const answered = (
  decision: PlanAnswer["decision"],
  recordedAt = NOW - 60
): PlanAnswer => ({ ...PROPOSAL, decision, policy: 10, recordedAt, seq: 1 })

describe("CLR5: a routine's past runs are its steps dialled one after another, a step marked done counting (C2205)", () => {
  it("reads one run a night, with the steps done in it", () => {
    const runs = runsOf(PREPARE, world(NOW, { checkIns: NIGHTS }))
    expect(runs).toHaveLength(6)
    expect(runs.map((r) => r.done.has(TEETH))).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
    ])
  })

  it("reads a step hidden since as in its run, never as leaving it (review on #3968)", () => {
    const hidden = hiding("bathe")
    const w = world(NOW, { checkIns: NIGHTS })
    const runs = runsOf(PREPARE, {
      ...w,
      policy: { ...w.policy, modes: hidden },
    })
    expect(runs).toHaveLength(6)
    expect(runs.every((r) => r.done.has(BATHE))).toBe(true)
  })

  it("reads a hidden step said between two as in the run, never as leaving it (review on #3968)", () => {
    // Each said live, with no end: teeth, bathing (hidden since), clothes.
    const night = MON - 2
    const live = (task: Task, from: Minute): CheckIn =>
      said({ from, kind: "other", via: "dial", mode: task })
    const w = world(NOW, {
      checkIns: [
        live(TEETH, at(night, 22)),
        live(BATHE, at(night, 22, 6)),
        live("home/sleep/prepare/clothes", at(night, 22, 12)),
        dialled("home/sleep/prepare/bed", at(night, 22, 20)),
      ],
    })
    const runs = runsOf(PREPARE, {
      ...w,
      policy: { ...w.policy, modes: hiding("bathe") },
    })
    expect(runs).toHaveLength(1)
    expect(runs[0]?.done.has(TEETH)).toBe(true)
    expect(runs[0]?.done.has("home/sleep/prepare/clothes")).toBe(true)
  })

  it("counts a step marked done with no time in its run", () => {
    const night = MON - 5
    const mark: StepMark = {
      task: TEETH,
      routine: at(night, 22),
      mark: "done",
      recordedAt: at(night, 22, 30),
      seq: 99,
    }
    const runs = runsOf(
      PREPARE,
      world(NOW, { checkIns: NIGHTS, marks: [mark] })
    )
    expect(runs[1]?.done.has(TEETH)).toBe(true)
  })

  it("reads a step said live and kept long as one run with the steps after it", () => {
    // In bed from 06:00, said live; washed at 07:10, dressed at 07:25.
    const morning = (day: Day): ReadonlyArray<CheckIn> =>
      (
        [
          ["home/wake/in-bed", at(day, 6)],
          ["home/wake/wash", at(day, 7, 10)],
          ["home/wake/dress", at(day, 7, 25)],
        ] as const
      ).map(([mode, from]) => said({ from, kind: "other", via: "dial", mode }))
    const runs = runsOf(
      "home/wake",
      world(NOW, { checkIns: [...morning(MON - 2), ...morning(MON - 1)] })
    )
    expect(runs).toHaveLength(2)
    expect(runs.map((r) => r.done.size)).toEqual([3, 3])
  })

  it("reads a run that crosses midnight whole", () => {
    // Started last night, the bed made after midnight, this morning.
    const late = [
      dialled(TEETH, at(MON - 1, 23, 40)),
      dialled("home/sleep/prepare/bed", at(MON, 0, 5)),
    ]
    // Read the next day, once it was over before that day began.
    const runs = runsOf(PREPARE, world(at(MON + 1, 12), { checkIns: late }))
    expect(runs).toHaveLength(1)
    expect(runs[0]?.done.has("home/sleep/prepare/bed")).toBe(true)
  })

  it("reads no run still going past midnight, so the count holds all day", () => {
    const late = [
      dialled(TEETH, at(MON - 1, 23, 50)),
      dialled("home/sleep/prepare/bed", at(MON, 0, 15)),
    ]
    expect(runsOf(PREPARE, world(at(MON, 0, 30), { checkIns: late }))).toEqual(
      []
    )
  })

  it("ends a run where a task outside the routine was kept, as the Now face does (C2188)", () => {
    const tv = said({
      from: at(MON - 1, 21, 5),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
    })
    const steps = [
      dialled(TEETH, at(MON - 1, 21)),
      tv,
      dialled(BATHE, at(MON - 1, 21, 10)),
    ]
    const runs = runsOf(PREPARE, world(NOW, { checkIns: steps }))
    expect(runs.map((r) => [...r.done])).toEqual([[TEETH], [BATHE]])
  })

  it("counts no step a later saying took over in full", () => {
    const misdial = dialled(TEETH, at(MON - 1, 22))
    const fixed = said({
      from: at(MON - 1, 22),
      until: at(MON - 1, 22, 5),
      kind: "other",
      via: "dial",
      mode: BATHE,
      recordedAt: at(MON - 1, 22, 1),
    })
    const runs = runsOf(PREPARE, world(NOW, { checkIns: [misdial, fixed] }))
    expect(runs.map((r) => [...r.done])).toEqual([[BATHE]])
  })

  it("reads no run of today, so the count holds all day", () => {
    const tonight = dialled(BATHE, at(MON, 0, 30))
    expect(
      runsOf(PREPARE, world(NOW, { checkIns: [...NIGHTS, tonight] }))
    ).toHaveLength(6)
  })
})

describe("CLR6: a step left undone on half its routine's last runs is proposed to be pointed out (C2205)", () => {
  const w = world(NOW, { checkIns: NIGHTS })

  it("proposes the step left undone, and not the one done each night", () => {
    expect(remindOf(TEETH, w, [])).toEqual(PROPOSAL)
    expect(remindOf(BATHE, w, [])).toBeNull()
  })

  it("proposes nothing for a task that is no routine's step", () => {
    expect(remindOf("home/clean", w, [])).toBeNull()
  })

  it("asks no more once declined, until the decline is older than the days Clock reads", () => {
    expect(remindOf(TEETH, w, [answered("declined")])).toBeNull()
    expect(
      remindOf(TEETH, w, [answered("declined", NOW - 29 * 24 * 60)])
    ).toEqual(PROPOSAL)
  })

  it("is a reminder in the policy once accepted, and asks no more", () => {
    const policy = policyOf({ ...fold([]), answers: [answered("accepted")] })
    expect(policy.reminders).toEqual([TEETH])
    expect(remindOf(TEETH, { ...w, policy }, [])).toBeNull()
    expect(
      policyOf({
        ...fold([]),
        answers: [answered("accepted"), answered("declined", NOW)],
      })
    ).toBe(CLOCK_POLICY)
  })
})
