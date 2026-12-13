import { describe, expect, it } from "vitest"

import { dayKindOf } from "@/lib/clock/day-kind"
import { fold } from "@/lib/clock/fold"
import type { Task } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { policyOf } from "@/lib/clock/tune"
import type { CheckIn, Day, PlanAnswer, SplitProposal } from "@/lib/clock/types"
import { splitOf, targetOf, usualOf } from "@/lib/clock/usual"

import { at, said, SUNDAY, world } from "./world"

/** The Monday four weeks in: Saturdays 12, 19 and 26 are each a first day off. */
const MON: Day = 28
const NOW = at(MON, 12)

const IN_BED: Task = "home/wake/in-bed"

/** Awake in bed from 06:00 on `day`, for `minutes`. */
const inBed = (day: Day, minutes: number): CheckIn =>
  said({
    from: at(day, 6),
    until: at(day, 6, minutes),
    kind: "other",
    via: "dial",
    mode: IN_BED,
  })

/** Three weeks of mornings: two hours in bed each Saturday, twenty-five minutes every other day. */
const MORNINGS: ReadonlyArray<CheckIn> = Array.from({ length: 21 }, (_, i) => {
  const day = MON - 21 + i
  return inBed(day, day % 7 === 5 ? 120 : 25)
})

const SPLIT: SplitProposal = {
  of: "split",
  task: IN_BED,
  context: "first-off",
  as: "target",
  minutes: 120,
  usual: 120,
  otherwise: 25,
  seen: 3,
  ofDays: 3,
}

const answered = (
  p: SplitProposal,
  decision: PlanAnswer["decision"],
  recordedAt = NOW - 60
): PlanAnswer => ({ ...p, decision, policy: 8, recordedAt, seq: 1 })

describe("CLX1: a day's kind is a base kind from the shifts around it, and marks (C2203)", () => {
  const w = world(NOW)

  it("reads a workday, the first day off after one, and a day off", () => {
    expect(dayKindOf(MON, w).base).toBe("workday")
    expect(dayKindOf(SUNDAY - 1, w).base).toBe("first-off")
    expect(dayKindOf(SUNDAY, w).base).toBe("off")
  })

  it("marks a game day, and a day whose sleep began past midnight", () => {
    expect(dayKindOf(SUNDAY, w).marks).toEqual(["game-day"])
    const late = world(NOW, {
      checkIns: [said({ from: at(MON, 0, 40), kind: "sleep" })],
    })
    expect(dayKindOf(MON, late).marks).toEqual(["late-night"])
    expect(dayKindOf(MON, w).marks).toEqual([])
  })

  it("marks no late night for a sleep corrected away, and still marks one shortened", () => {
    const sleep = said({
      from: at(MON, 0, 40),
      until: at(MON, 7),
      kind: "sleep",
    })
    // Recalled afterwards: up all night, the sleep said at 00:40 was not one.
    const away = said({
      from: at(MON, 0, 30),
      until: at(MON, 7),
      kind: "other",
      recordedAt: at(MON, 9),
    })
    expect(
      dayKindOf(MON, world(NOW, { checkIns: [sleep, away] })).marks
    ).toEqual([])
    // Up until 3:00, then asleep: a later night still.
    const up = said({
      from: at(MON, 0, 30),
      until: at(MON, 3),
      kind: "other",
      recordedAt: at(MON, 9),
    })
    expect(dayKindOf(MON, world(NOW, { checkIns: [sleep, up] })).marks).toEqual(
      ["late-night"]
    )
  })

  it("still marks a late night when the sleep holds only for its last minutes before six", () => {
    const sleep = said({
      from: at(MON, 0, 42),
      until: at(MON, 7),
      kind: "sleep",
    })
    // Up until 05:58: asleep from then, past six.
    const up = said({
      from: at(MON, 0, 30),
      until: at(MON, 5, 58),
      kind: "other",
      recordedAt: at(MON, 9),
    })
    expect(dayKindOf(MON, world(NOW, { checkIns: [sleep, up] })).marks).toEqual(
      ["late-night"]
    )
  })

  it("marks a late night for a sleep a recorded session held off past its start", () => {
    const sleep = said({ from: at(MON, 0, 40), kind: "sleep" })
    // Practice recorded from 00:30 to 01:10: asleep from then.
    const recorded = [
      {
        practice: "topik" as const,
        reached: "finished" as const,
        from: at(MON, 0, 30),
        minutes: 40,
      },
    ]
    expect(
      dayKindOf(MON, world(NOW, { checkIns: [sleep], recorded })).marks
    ).toEqual(["late-night"])
  })

  it("marks no late night for a sleep said now when something said after it is what Now shows", () => {
    const now = at(MON, 0, 40)
    const sleep = said({ from: now, kind: "sleep" })
    const other = said({ from: now, kind: "other" })
    expect(
      dayKindOf(MON, world(now, { checkIns: [sleep, other] })).marks
    ).toEqual([])
  })

  it("marks a late night from the minute a sleep is said", () => {
    const now = at(MON, 0, 40)
    const sleep = said({ from: now, kind: "sleep" })
    expect(dayKindOf(MON, world(now, { checkIns: [sleep] })).marks).toEqual([
      "late-night",
    ])
  })
})

describe("CLX2: a context whose days ran clearly unlike the rest is proposed as its own case (C2203)", () => {
  const w = world(NOW, { checkIns: MORNINGS })

  it("proposes the first day off for a step long on each of them, as a target", () => {
    expect(splitOf(IN_BED, w, [])).toEqual(SPLIT)
  })

  it("counts days, not times, and measures a day by its middle run: twice a morning is one day", () => {
    const twice = world(NOW, {
      checkIns: MORNINGS.flatMap((c) => [
        c,
        { ...c, from: c.from + 300, until: (c.until ?? c.from) + 300 },
      ]),
    })
    expect(splitOf(IN_BED, twice, [])).toMatchObject({
      context: "first-off",
      usual: 120,
      otherwise: 25,
      seen: 3,
      ofDays: 3,
    })
  })

  it("proposes nothing on too few days of the context", () => {
    const two = world(NOW, { checkIns: MORNINGS.slice(7) })
    expect(splitOf(IN_BED, two, [])).toBeNull()
  })

  it("proposes nothing where the days differ by less than the policy's bounds", () => {
    const close = world(NOW, {
      checkIns: MORNINGS.map((c) =>
        c.until !== undefined && c.until - c.from === 120
          ? { ...c, until: c.from + 45 }
          : c
      ),
    })
    expect(splitOf(IN_BED, close, [])).toBeNull()
  })

  it("asks no more once declined, until the decline is older than the days Clock reads", () => {
    expect(splitOf(IN_BED, w, [answered(SPLIT, "declined")])).toBeNull()
    const long = answered(SPLIT, "declined", NOW - 29 * 24 * 60)
    expect(splitOf(IN_BED, w, [long])).toEqual(SPLIT)
  })
})

describe("CLX3: an accepted split is a case: its number holds on its days, the rest learn as before (C2203)", () => {
  const known = fold([])
  const policy = policyOf({
    ...known,
    answers: [answered({ ...SPLIT, minutes: 105 }, "accepted")],
  })
  const on = (day: Day): World => ({
    ...world(at(day, 6, 10), { checkIns: MORNINGS }),
    policy,
  })

  it("is in the policy, with the number the owner named", () => {
    expect(policy.cases).toEqual([
      { task: IN_BED, context: "first-off", as: "target", minutes: 105 },
    ])
    expect(policyOf({ ...known, answers: [answered(SPLIT, "declined")] })).toBe(
      CLOCK_POLICY
    )
  })

  it("sets the step's target on its days, and leaves the owner's on the rest", () => {
    expect(targetOf(IN_BED, on(MON + 5))).toBe(105)
    expect(targetOf(IN_BED, on(MON))).toBe(CLOCK_POLICY.targets[IN_BED])
  })

  it("is asked no more once made, nor its other days proposed against the days it holds", () => {
    expect(splitOf(IN_BED, on(MON), [])).toBeNull()
  })

  it("leaves the days a case holds out of the next split, so its opposite isn't asked", () => {
    // Cleaning: an hour and a half on workdays, half an hour at weekends.
    const checkIns = Array.from({ length: 21 }, (_, i) => {
      const day = MON - 21 + i
      return said({
        from: at(day, 18),
        until: at(day, 18, day % 7 < 5 ? 90 : 30),
        kind: "other",
        via: "dial",
        mode: "home/clean",
      })
    })
    const w = world(NOW, { checkIns })
    expect(splitOf("home/clean", w, [])).toMatchObject({ context: "workday" })
    const made = {
      ...w,
      policy: {
        ...CLOCK_POLICY,
        cases: [
          {
            task: "home/clean" as const,
            context: "workday" as const,
            as: "expectation" as const,
            minutes: 90,
          },
        ],
      },
    }
    expect(splitOf("home/clean", made, [])).toBeNull()
  })

  it("gives each step the target of its own day, across midnight", () => {
    // Friday 23:50 into the first day off: a step started Friday keeps Friday's.
    const w = { ...world(at(MON + 5, 0, 5)), policy }
    expect(targetOf(IN_BED, w, at(MON + 4, 23, 50))).toBe(
      CLOCK_POLICY.targets[IN_BED]
    )
    expect(targetOf(IN_BED, w)).toBe(105)
  })

  it("leaves a case's days out of a learned usual, and gives its own number on them", () => {
    const cleaned = (day: Day, minutes: number): CheckIn =>
      said({
        from: at(day, 10),
        until: at(day, 10, minutes),
        kind: "other",
        via: "dial",
        mode: "home/clean",
      })
    const checkIns = Array.from({ length: 21 }, (_, i) => {
      const day = MON - 21 + i
      return cleaned(day, day % 7 === 5 ? 90 : 30)
    })
    const cased = {
      ...CLOCK_POLICY,
      cases: [
        {
          task: "home/clean" as const,
          context: "first-off" as const,
          as: "expectation" as const,
          minutes: 90,
        },
      ],
    }
    const w = { ...world(NOW, { checkIns }), policy: cased }
    expect(usualOf("home/clean", w, at(MON, 10))).toBe(30)
    expect(usualOf("home/clean", w, at(MON + 5, 10))).toBe(90)
    // Without the case, Saturdays count with the rest.
    expect(usualOf("home/clean", world(NOW, { checkIns }), NOW)).toBe(30)
  })
})
